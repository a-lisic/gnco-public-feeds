# GNCO public feeds

This repository builds the public event, message, and series files used by
goodnewsco.church. GitHub Actions reads Good News Co.'s public Church Center
organization data, mirrors each public record's associated artwork, and deploys
the generated `dist-pages/` directory to GitHub Pages.

The repository requires no Planning Center credential, API key, PAT, OAuth
secret, or repository secret. Do not add one. Generated files contain public
Church Center content only and must never be used for form submissions,
donations, passwords, or other sensitive transactions.

## Commands

```bash
npm ci
npm run typecheck
npm test

PUBLIC_BASE_URL="https://OWNER.github.io/REPOSITORY/" \
PREVIOUS_BASE_URL="https://OWNER.github.io/REPOSITORY/" \
npm run build
```

Production runs use `.github/workflows/refresh-gnco-feeds.yml`. The Pages
publishing source must be set to **GitHub Actions**, and only the default branch
may deploy to the `github-pages` environment.

The schedule runs every 20 minutes and is not a real-time guarantee. Use **Run workflow** on the
default branch when a newly published Church Center item must appear promptly.
GitHub can automatically disable schedules in a public repository after 60 days
without repository activity, so GNCO must verify the workflow and `health.json`
at least monthly.

Artwork is mirrored only from an explicit HTTPS host allowlist. A missing,
unsupported, or newly hosted image is published as `null` so current event or
message facts are never held back by optional artwork. If a source stream
itself cannot refresh, the build preserves its last known records for local
diagnosis but exits unsuccessfully; GitHub Actions will not deploy that stale
build or falsely report a healthy refresh.

## Automatic sermon archive

`v1/messages.json` now contains the complete public channel archive, not a recent
12-item window. `archiveComplete: true` is emitted only after every provider page
and public notes document succeeds. Pagination is bounded to 5,000 records and
checks provider totals/duplicate IDs. A failed refresh never replaces production
with a partial archive. New, edited and removed public episodes follow PCO on the
next successful scheduled run. Drafts/private source files and personal note
responses are not read. Public outline, Scripture references and validated
YouTube IDs accompany metadata; scripts/styles/personal controls are removed. The text-only `notes` block tree preserves source headings, lists, line breaks, strong/italic emphasis, public template answers and Scripture quotations with their references. Bible translation labels remain as published. Legacy `outline` stays available for search/backward compatibility.

The church website renders `/messages/{episodeId}` on demand, updates searchable
notes and its sitemap, and needs no manual import/deploy per sermon. Sunday Ops
links to the website status check. Normal cadence is 20 minutes plus website
cache refresh; Actions delays/outages are possible. Check `health.json`, message
`sourceFetchedAt`, and Actions logs if an item is late; rerun **Refresh GNCO public
feeds** after correcting public PCO source information. Removing a public episode
removes it from the next complete feed. Rollback is a scoped Git revert; there are
no migrations/secrets. Do not restore an old deployment to remove a sermon—remove
it in PCO and run the feed instead.

To audit reading-note fidelity after a build, run
`npx tsx scripts/verify-note-fidelity.ts`. It compares every public source note
with the structured output, excluding repeated source headers and personal
controls. Unknown block elements or excessive nesting fail the refresh rather
than silently dropping teaching. No provider HTML is published for execution.

## Independent automatic freshness recovery

The optional [Railway watchdog](railway-crons/feed-refresh/README.md) checks the public message feed every 20 minutes and dispatches the existing validated publisher once source age reaches 45 minutes. This avoids relying on punctual GitHub scheduled dispatches. The publisher itself remains credential-free; only the separate Railway watchdog needs a fine-grained token limited to Actions write for this repository. That token is never stored in the repository. Deployment alone does not enable recovery: install the scoped credential, explicitly enable, and verify scheduled execution plus actual public freshness. The website’s two-hour freshness guard remains unchanged.
