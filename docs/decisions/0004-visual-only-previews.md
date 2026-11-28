# 0004: Visual-only previews

Status: proposed, Nov 27, 2026.

## Context

- A pull request that changes the UI is easier to review when you can open it in a browser rather than read the diff.
- Sign-in is a `__Host-session` cookie shared between sibling subdomains of nleffers.dev, and the API allows exact origins per environment, with credentials (API repo records 0004 and 0005).
- Cloudflare gives each uploaded Worker version a URL on `*.workers.dev`, optionally with a stable alias (Version URLs). The production Worker has them off (record 0003).
- Previews aren't in week one; they come after the foundation is built.
- `*.workers.dev` is a different registrable domain from nleffers.dev, so a page there is cross-site to the API: the session cookie doesn't flow, and its origin isn't on any allowlist. API repo record 0004 already says previews are visual-only.

## Options considered

| Option | Verdict | Why |
|---|---|---|
| Aliased Version URLs on the staging Worker, uploaded from CI | Chosen | Uploading a version doesn't deploy it, so staging traffic is untouched; one stable URL per pull request; uses the CI artifact like every other upload |
| Cloudflare Previews (`wrangler preview`) | Rejected for now | Built for isolated per-branch environments with their own resources; an assets-only app has no resources to isolate, and it needs a newer Wrangler and a `previews` config block for the same result |
| Previews on a custom domain under nleffers.dev, so they can sign in | Rejected | Cloudflare would issue a wildcard name (`*.<host>`), and the API would have to allow a wildcard of origins with credentials. That gives up the exact-origin rule in API repo record 0004 for a convenience |
| Workers Builds (Cloudflare builds and comments on pull requests) | Rejected | Connects the repo to Cloudflare through a GitHub App and builds on Cloudflare's side, outside the build-once CI artifact (record 0003) |
| No previews | Rejected | Reviewing screens from screenshots or by checking out the branch is slower, and previews cost nothing here |

## Decision

- **Previews are for looking, not for behaviour.** They show layout, styling and screens that don't need data. Anything that needs a signed-in user is checked on staging after merge.
- **They run on the staging Worker.** It sets `preview_urls = true`; production keeps `preview_urls = false` (record 0003). `workers_dev = false` on both stays as it is: only version URLs are on `*.workers.dev`, never the Worker's main URL.
- **One alias per pull request.** CI builds the artifact as usual (frontend#2), adds the preview's config.json, and runs `wrangler versions upload --env staging --preview-alias pr-<number>`. Each Worker version carries its own static assets, and a request is served from the selected version's files, so the preview shows exactly what was uploaded. The alias gives a stable URL, `pr-<number>-<worker-name>.<subdomain>.workers.dev`, which CI posts on the pull request. Commenting needs `pull-requests: write` in the job's `permissions`.
- **config.json:** the preview uses `config/staging.json`. API calls from a preview reach the staging API and are refused (not an allowed origin), so screens show their error and empty states. No mock API and no extra config field (record 0001: fields are added only when a real value needs one).
- **Previews use their own GitHub environment, `preview`,** with its own Cloudflare token. Using the `staging` environment would record every pull request as a deployment to staging, which muddies the staging history you'd check during an incident. A separate token can also be revoked on its own; like the others, it reaches the whole account (record 0003).
- **Only pull requests from branches in this repo get a preview.** The upload needs a Cloudflare token, and record 0003 notes a staging token can also deploy production. The workflow uses `pull_request`, under which GitHub passes no secrets to runs from forks, and never `pull_request_target`, which runs with secrets and which GitHub warns against for code from a pull request.
- **Public and unlisted.** Version URLs are public. The link is posted only on the pull request, and a preview serves only the app's static files, with no data, so no access control is added. Every environment gets the same `_headers` file, so a `noindex` rule has to match preview hosts only; until the host-matching rule below is confirmed, nothing stops search engines indexing a preview.

## Environments

| | Previews |
|---|---|
| Development, test | Not involved |
| CI | Builds the artifact once; on a pull request from this repo, also uploads it as a preview version |
| Staging | The staging Worker hosts preview versions; staging's own traffic is unaffected |
| Production | Never: `preview_urls = false` |
| Preview | `pr-<number>` alias on the staging Worker, using `config/staging.json`, visual-only |

## Proposed details

To confirm while building:

- That Cloudflare accepts `preview_urls = true` with `workers_dev = false`. Wrangler sends the two as separate values, and Cloudflare's API stores them as separate fields (`enabled`, `previews_enabled`), but neither the docs nor the client code shows the server's answer. The first staging deploy settles it.
- That re-uploading with the same alias moves it to the new version on each push. Cloudflare's docs say "the alias points at the version uploaded by that command" but not what happens to an alias that already exists. The second push to a pull request settles it.
- A `noindex` header for previews only: a `_headers` rule for `https://*.workers.dev/*` setting `X-Robots-Tag: noindex`. Cloudflare's asset-serving code matches rules that start with `https://` against the request's host and path, so the rule would never match chaosdesk-app. or staging-chaosdesk-app.; check on the first preview with `curl -I` that the header appears there and not on staging. If it works, the "Public and unlisted" bullet adds it.
- Cleanup: none planned. Versions are kept for 30 days unless among the 100 most recent, and only the 1,000 most recent aliases are kept.

## Consequences

- Better: every UI pull request gets a link to click; nothing new to host or pay for; staging and production traffic are untouched.
- Worse: reviewers can't see signed-in screens with data, so some UI review waits for staging. Every preview job holds a token that can deploy any Worker on the account (record 0003).

## Revisit when

- Reviewing signed-in screens before merge becomes important. A mock API in previews, switched on by a config field, is the likely answer.
- The repo starts accepting pull requests from people outside the project.
