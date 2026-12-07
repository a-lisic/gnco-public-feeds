"""Refresh the public feed through its existing, validated GitHub Pages workflow."""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import time
import urllib.error
import urllib.request

FEED_URL = "https://a-lisic.github.io/gnco-public-feeds/v1/messages.json"
API = "https://api.github.com/repos/a-lisic/gnco-public-feeds/actions/workflows/refresh-gnco-feeds.yml"
MAX_AGE_SECONDS = 45 * 60
WAIT_SECONDS = 10 * 60
POLL_SECONDS = 30
MAX_BYTES = 4 * 1024 * 1024


class RefreshError(Exception):
    pass


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class Transport:
    def __init__(self):
        self.opener = urllib.request.build_opener(NoRedirect)

    def request(self, url, *, token=None, body=None, method=None):
        headers = {"Accept": "application/vnd.github+json" if token else "application/json",
                   "User-Agent": "GNCO-Public-Feed-Watchdog/1.0", "Cache-Control": "no-cache"}
        if token:
            # Never forward this credential to the public feed or a redirect.
            if not url.startswith(API):
                raise RefreshError("Credential destination rejected")
            headers["Authorization"] = "Bearer " + token
            headers["X-GitHub-Api-Version"] = "2022-11-28"
        data = None if body is None else json.dumps(body).encode()
        if data is not None:
            headers["Content-Type"] = "application/json"
        request = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with self.opener.open(request, timeout=20) as response:
                raw = response.read(MAX_BYTES + 1)
                if len(raw) > MAX_BYTES:
                    raise RefreshError("Response exceeded size limit")
                return response.status, json.loads(raw) if raw.strip() else None
        except urllib.error.HTTPError as error:
            # Provider bodies and request headers never enter logs.
            raise RefreshError(f"HTTP {error.code} from {'GitHub' if token else 'public feed'}") from None
        except (urllib.error.URLError, TimeoutError, ValueError):
            raise RefreshError(f"Invalid or unavailable {'GitHub' if token else 'public feed'} response") from None


def timestamp(value):
    if not isinstance(value, str):
        raise RefreshError("Missing source timestamp")
    try:
        parsed = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            raise ValueError()
        return parsed.timestamp()
    except ValueError:
        raise RefreshError("Invalid source timestamp") from None


def feed_state(payload, now):
    if not isinstance(payload, dict) or payload.get("schemaVersion") != 1 or payload.get("stream") != "messages":
        raise RefreshError("Invalid message feed identity")
    if payload.get("status") != "live" or payload.get("archiveComplete") is not True or not isinstance(payload.get("records"), list):
        raise RefreshError("Message archive is not complete and live")
    fetched = timestamp(payload.get("sourceFetchedAt"))
    age = now - fetched
    if age < -300:
        raise RefreshError("Source timestamp is in the future")
    return {"sourceFetchedAt": payload["sourceFetchedAt"], "sourceEpoch": fetched,
            "ageSeconds": max(0, int(age)), "records": len(payload["records"])}


def refresh(transport, token, *, now=time.time, sleep=time.sleep, verify_recovery=False):
    started = now()
    previous = None
    try:
        status, payload = transport.request(FEED_URL)
        if status != 200:
            raise RefreshError("Public feed did not return HTTP 200")
        previous = feed_state(payload, now())
        if previous["ageSeconds"] < MAX_AGE_SECONDS and not verify_recovery:
            return {"ok": True, "action": "fresh-no-op", **previous}
    except RefreshError:
        pass  # A broken public feed also merits a validated republish attempt.

    if not token or not token.startswith("github_pat_"):
        raise RefreshError("A repository-limited fine-grained GNCO_FEED_ACTIONS_TOKEN is required for recovery")

    status, workflow = transport.request(API, token=token)
    if status != 200 or not isinstance(workflow, dict):
        raise RefreshError("Invalid GitHub workflow state")
    if workflow.get("state") == "disabled_inactivity":
        status, _ = transport.request(API + "/enable", token=token, method="PUT")
        if status != 204:
            raise RefreshError("Could not restore the inactivity-disabled feed schedule")
    elif workflow.get("state") != "active":
        raise RefreshError("Feed workflow is deliberately disabled or unavailable; automatic recovery will not override it")

    # Avoid resetting a queued/running build when the independent schedules overlap.
    status, payload = transport.request(API + "/runs?branch=main&per_page=20", token=token)
    if status != 200 or not isinstance(payload, dict) or not isinstance(payload.get("workflow_runs"), list):
        raise RefreshError("Invalid GitHub workflow-run listing")
    active = []
    for run in payload["workflow_runs"]:
        if not isinstance(run, dict) or run.get("head_branch") != "main":
            continue
        if run.get("status") in {"queued", "in_progress", "waiting", "pending", "requested"}:
            created = timestamp(run.get("created_at"))
            if started - created <= 20 * 60:
                active.append(run)
    action = "await-existing-run" if active else "dispatched"
    if not active:
        status, _ = transport.request(API + "/dispatches", token=token, body={"ref": "main"})
        if status not in {200, 204}:
            raise RefreshError("GitHub did not accept the dispatch")

    # Dispatch acceptance alone is not success. Verify the actual public source age
    # and that this attempt advances it rather than reusing an old healthy cache.
    while now() - started < WAIT_SECONDS:
        sleep(POLL_SECONDS)
        try:
            status, payload = transport.request(FEED_URL)
            if status != 200:
                continue
            current = feed_state(payload, now())
            if current["ageSeconds"] < MAX_AGE_SECONDS and (previous is None or current["sourceEpoch"] > previous["sourceEpoch"]):
                return {"ok": True, "action": action, **current}
        except RefreshError:
            continue
    raise RefreshError("Refresh did not produce a fresh complete public feed within 10 minutes; inspect the existing workflow")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--verify-recovery", action="store_true",
                        help="One explicit recovery test even when the feed is fresh; never used by cron")
    args = parser.parse_args()
    if os.environ.get("GNCO_FEED_REFRESH_ENABLED") != "1":
        print(json.dumps({"ok": False, "action": "not-enabled", "note": "Recovery is not active until the scoped credential is installed and explicitly enabled."}))
        return 0
    try:
        result = refresh(Transport(), os.environ.get("GNCO_FEED_ACTIONS_TOKEN", "").strip(), verify_recovery=args.verify_recovery)
        result.pop("sourceEpoch", None)
        print(json.dumps(result, sort_keys=True))
        return 0
    except RefreshError as error:
        print(json.dumps({"ok": False, "error": str(error)}))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
