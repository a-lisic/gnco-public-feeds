# Public feed freshness watchdog

This independent Railway cron checks the existing GitHub Pages sermon feed every
20 minutes (`13,33,53 * * * *` UTC). At 45 minutes of source age, or if the feed is
unavailable/incomplete, it dispatches the existing `main` publishing workflow in
`a-lisic/gnco-public-feeds`. GitHub's original schedule remains as another trigger.
The validated publisher, public source, artwork, endpoints and consumers are not
replaced. No private Planning Center data, messages, email or learner data are read.

A recently queued/running default-branch workflow is allowed to finish rather than
being canceled. The process waits up to 10 minutes for the actual public JSON to
become complete, live and newer—not merely for dispatch acceptance. A healthy,
younger feed is a no-op. An accepted but ineffective dispatch, malformed feed,
expired/revoked credential or provider failure exits nonzero. Logs contain public
source age, record count and outcome, never tokens, request headers or arbitrary
provider error bodies. Credential-bearing redirects are refused. A workflow disabled by GitHub for repository inactivity is re-enabled; a deliberately disabled workflow is respected and fails closed.

## One-time secure setup

Create a **fine-grained GitHub personal access token** with:

- Resource owner: `a-lisic`.
- Repository access: only `gnco-public-feeds`.
- Repository permission: **Actions: Read and write**. Metadata read is automatic.
- No account permissions, Contents write, Pages write or other repositories.
- An explicit expiration appropriate to the owner's rotation policy. Renew it
  before expiration; an expired token cannot repair a stale feed.

Store it **only in Railway** as `GNCO_FEED_ACTIONS_TOKEN` on the dedicated
`public-feed-refresh` service. Do not paste it into chat, Git, CLI arguments, logs,
this repository, or GitHub repository secrets. Never reuse the owner's broad
`gh` login/OAuth token. Runtime rejects classic/OAuth tokens as an additional guard;
that prefix check does not independently prove the token's actual permission scope.

Then set `GNCO_FEED_REFRESH_ENABLED=1`. Until that explicit enablement, the service
logs `not-enabled` and makes no requests; a deployed disabled service is not an
operational recovery system. No inbound domain or HTTP listener is needed.

## Deploy and verify

Use the existing GNCO Railway project and production environment. Root the service
at `railway-crons/feed-refresh` so its Dockerfile/config are used. The image runs
as `nobody`, uses only Python's standard library and exits after each task.

```sh
railway up railway-crons/feed-refresh --path-as-root \
  --service public-feed-refresh --environment production --detach
# On Railway CLI versions that support cron, or use the dashboard run history:
railway cron run --service public-feed-refresh --environment production
railway cron list --service public-feed-refresh --environment production
```

Creating a directory or merging code does not activate a schedule. Confirm provider
`cronSchedule`, exact deployed revision/root, scoped credential and enable flag.
Validate a fresh no-op and an explicit end-to-end recovery test using the scoped
service variables (from this directory):

```sh
railway run --service public-feed-refresh --environment production -- \
  python3 trigger.py --verify-recovery
```

The explicit test bypasses the fresh no-op once but still requires the actual
public source timestamp to advance. It is never in the cron start command and
cannot leave a force-refresh environment switch enabled. Also confirm a normal
scheduled execution in Railway’s run history. The 45-minute recovery threshold and
20-minute checks provide headroom before the website's unchanged two-hour limit.
Railway timing is not exact, and simultaneous GitHub/Railway/provider outages can
still delay publication. Do not weaken the website's freshness guard to hide that.

Inspect failures in the Railway execution logs and the existing GitHub Actions
workflow. Railway must show a terminal execution; long-running processes would
cause subsequent cron starts to be skipped. Rotate/revoke a compromised or expired
token. To roll back, set enablement to0; the original GitHub schedule and retained
public deployment continue. No data migration or restore is needed.

## Tests

```sh
python3 -m unittest discover -s railway-crons/feed-refresh -p 'test_*.py' -v
```

Tests capture network calls and simulate time. They cover stale/fresh feeds,
queued/running overlap, partial/unavailable data, exact dispatch target, broad or
missing credentials, redirects/destination guards, publication timeout, timestamp
validation and explicit disabled state. No test publishes content or sends messages.

Sources: https://docs.railway.com/cron-jobs and
https://docs.github.com/en/rest/actions/workflows#create-a-workflow-dispatch-event.
