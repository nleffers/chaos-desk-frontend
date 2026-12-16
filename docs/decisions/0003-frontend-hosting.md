# 0003: Frontend hosting

Status: accepted, Nov 27, 2026 (merged in #11); updated Dec 1, Dec 2 and Dec 16.

## Context

- The app is a static bundle with no server code (record 0002), configured at runtime by `/config.json` (record 0001).
- One build is made in CI (frontend#2) and the same files go to staging, then to production on approval (frontend#3, frontend#6).
- The domain, DNS and Email Routing are already in one Cloudflare account, and the app lives at chaosdesk-app. and staging-chaosdesk-app. (API repo record 0004).
- The project will use Workers for inbound email too: the planned Email Worker that posts to Action Mailbox (API repo record 0004).

## Options considered

| Option | Verdict | Why |
|---|---|---|
| Cloudflare Workers static assets, no Worker script | Chosen | Same account as DNS and Email Routing, and the same tool (Wrangler) as the planned Email Worker; requests to static assets are free and unlimited; no code runs, so there is nothing to maintain or bill |
| Cloudflare Pages | Rejected | Cloudflare's own Pages docs say new static sites should start with Workers; Pages stays supported, but new feature work goes to Workers |
| A host outside Cloudflare (Netlify, Vercel, S3 + CloudFront) | Rejected | A second account and DNS hand-off for no gain; 0004's domain and certificate setup already assume Cloudflare. S3 + CloudFront is the AWS equivalent, covered in [How this would run on AWS](https://github.com/nleffers/chaos-desk-api/blob/main/docs/aws.md#the-vue-app-s3-and-cloudfront) |
| A Worker script serving the app | Rejected | Code to write and run for a static site; injecting config isn't needed (record 0001) |

## Decision

- **Workers static assets only.** The Wrangler config has `assets.directory` pointing at the build output and no `main`, so no Worker script runs.
- **Two Workers, one config.** One Wrangler config with `[env.staging]` and `[env.production]`. Each environment becomes its own Worker (`<name>-staging`, `<name>-production`). The top level sets no `routes`; each environment sets its own `routes`, `workers_dev` and `preview_urls` explicitly. Wrangler copies these from the top level into any environment that omits them, and an inherited custom domain is moved to that environment's Worker on deploy.
- **Custom domains.** Each Worker attaches to its hostname through `routes` with `custom_domain = true`: staging-chaosdesk-app. and chaosdesk-app.. Cloudflare creates the DNS record and an Advanced Certificate (the CAA record in API repo record 0004 covers its authorities). The hostname must not already have a CNAME record.
- **Never on the default URL** (API repo record 0004): `workers_dev = false` on both Workers.
- **`preview_urls = false` on production, set explicitly.** Disabling `workers_dev` doesn't disable Version or Preview URLs, and an omitted `preview_urls` leaves whatever setting already exists. Staging sets `preview_urls = true` for pull request previews (record 0004).
- **Single-page-app fallback:** `not_found_handling = "single-page-application"` on both. Any path that isn't a file returns index.html with 200 OK. History-mode routing (record 0002) depends on it for deep links, and config.json validation (record 0001) is written to catch it.
- **Promotion, not rebuilds.** CI builds once and keeps the files as an artifact. On merge to main, the staging upload adds `config/staging.json` to the artifact as `config.json` and deploys it. On approval, the production upload adds `config/production.json` to the same artifact and deploys it. Everything else is byte-identical.
- **CI authenticates with a Cloudflare API token** using the Edit Cloudflare Workers permission, restricted to this account, plus the account ID. Following API repo record 0002's pattern, each is stored as a GitHub environment secret: a staging token in the `staging` environment and a production token in the `production` environment. GitHub releases an environment's secrets only to jobs that reference it, and only after its protection rules pass, so the production token exists in a job only after approval (frontend#6).
- **Caching.** A `_headers` file gives hashed build files (Vite's `dist/assets/`) a long immutable cache. config.json gets no rule (record 0001: the loader fetches it with `no-store`). index.html keeps Cloudflare's default, `public, max-age=0, must-revalidate` with an ETag, so a new deploy is picked up on the next load.
- **Stale tabs reload themselves.** A tab left open across a deploy can ask for a hashed file the new deploy removed; it gets index.html back and the import fails. The app listens for Vite's `vite:preloadError` event and reloads the page at most once per session, using a sessionStorage flag, so the tab picks up the new build, and a deploy that's genuinely broken shows an error instead of looping.
- **Rollback with `wrangler rollback`**, which sends all traffic back to an earlier Worker version. It covers the 100 most recent versions, and versions older than 30 days may be deleted. For anything older, redeploy an older CI artifact, which GitHub keeps for 90 days by default. The two methods cover each other.

## Environments

| | Hosting |
|---|---|
| Development | None; Vite dev server (record 0002) |
| Test, CI | None; CI only builds the artifact (frontend#2) |
| Staging | `[env.staging]` Worker on staging-chaosdesk-app., deployed on merge to main (frontend#3) |
| Production | `[env.production]` Worker on chaosdesk-app., deployed on approval (frontend#6) |
| Preview | Aliased Version URLs on the staging Worker, uploaded from CI (record 0004) |

## Settled while building

Confirmed in frontend#3 (first deploy Dec 1):

- The config is `wrangler.jsonc` (Cloudflare recommends JSON config for new projects): `name: "chaosdesk-app"`, `assets.directory: "./dist"`, `not_found_handling: "single-page-application"`, no `main`. `env.staging` sets its own `routes` (`staging-chaosdesk-app.nleffers.dev`, `custom_domain: true`), `workers_dev: false` and `preview_urls: true`, and deploys as the Worker `chaosdesk-app-staging`. Cloudflare accepted `preview_urls: true` beside `workers_dev: false` without a warning.
- wrangler is a dev dependency (4.169.1), pinned by the lockfile, so CI and local commands such as `wrangler rollback` use one version. npm skips the install script of `workerd`, the local runtime only `wrangler dev` needs; deploying doesn't need it.
- CI's `deploy-staging` job runs on pushes to main after `build-and-test`, in the `staging` GitHub environment and a `staging` concurrency group that never cancels. It downloads that run's tested artifact (`download-artifact@v8`, which fails on a hash mismatch), copies `config/staging.json` to `config.json`, and runs `npx wrangler deploy --env staging` with telemetry off. The workflow cancels superseded runs only on pull requests (`cancel-in-progress: ${{ github.event_name == 'pull_request' }}`), so a deploy on main is never cut off.
- The token: the "Edit Cloudflare Workers" template has two permission policies, one for zones (Workers Routes Write) and one for the entire account (Workers Scripts Write and others). Workers Scripts Write has to stay in the account policy. Moved into a policy for specified zones, it no longer applies to the account, and the deploy fails with "No access to the specified resource" at wrangler's first call (reading the Worker's deployments), which happened on the first deploy.
- `_headers` is `public/_headers`: `/assets/*` gets `Cache-Control: public, max-age=31536000, immutable`; `index.html` and `config.json` keep Cloudflare's default, `public, max-age=0, must-revalidate`. As expected, a missing hashed file falls back to `index.html` with the immutable rule (checked with `curl`).
- The custom domain gets its own Advanced Certificate, as Cloudflare's docs say. On Dec 1 the zone's wildcard Universal SSL certificate (`*.nleffers.dev`, Let's Encrypt, issued Nov 27) was being served. By Dec 2, `staging-chaosdesk-app.` had its own Google Trust Services certificate, issued Dec 1 08:30 UTC (`openssl s_client`). Corrected Dec 2: this bullet first said it used the wildcard.

Confirmed in frontend#6 (first production deploy Dec 2):

- `env.production` sets `routes` (`chaosdesk-app.nleffers.dev`, `custom_domain: true`), `workers_dev: false` and `preview_urls: false`, and deploys as the Worker `chaosdesk-app-production`.
- CI's `deploy-production` job runs after `deploy-staging` on pushes to main, in the `production` GitHub environment, and in a `production` concurrency group that never cancels. That environment requires your approval, allows self-review, and accepts `main` only. The job downloads the same artifact, copies `config/production.json` to `config.json`, and runs `npx wrangler deploy --env production`.
- Concurrency moved from the whole run to each job. Every run on main now ends with a production job waiting for approval. GitHub's docs don't say whether a waiting run holds a run-wide concurrency group, and if it did, later runs and their staging deploys would queue behind it. `build-and-test` keeps the old rule: it cancels superseded runs on pull requests only, and queues on main.
- The production token is a separate token from the same template, with the same account-policy rule as staging's. It's held only in the `production` environment.
- The first deploy (version 08555ea6) served the app, its client-side routes and production's `config.json`. Like staging on its first day, the domain was served by the Universal SSL wildcard at first. By the next deploy, about an hour later, it had its own Advanced Certificate from Google Trust Services (`WE1`; `openssl s_client`, Dec 2). That was the first certificate issued under the CAA records added for API repo api#7.

Changed Dec 16:

- **Plain HTTP now redirects to HTTPS.** Until then, `http://` on both custom domains served the app over plain HTTP: Workers custom domains answer on both, and nothing redirected. Always Use HTTPS is now on for the zone (API repo record 0004, Dec 16), so Cloudflare answers `http://` on both with a 301 to `https://`. Checked with `curl`; production still serves `config.json`.

## Proposed details

To confirm while building:

- Free plan limits for static assets: 20,000 files per Worker version, 25 MiB per file, 100 `_headers` rules. The app is far below all three.
- `_headers` rules match the requested path and also apply to the SPA fallback, so a missing hashed file gets index.html with the immutable rule for that URL (confirmed Dec 1). Accepted: the import fails either way and the tab reloads itself (above). The cached copy matters only if a rollback brings back a file with that exact name and the same tab requested it in between.
- Whether a rollback restores that version's static files and config.json. Cloudflare says each Worker version has its own static assets but doesn't say rollback restores them; confirm in the week-one rollback drill on staging.

## Consequences

- Better: no server code for the frontend; one account and one tool for DNS, mail and hosting; staging and production run the same files.
- Worse: the frontend is tied to Cloudflare (moving means new DNS, certificates and deploy jobs); the Workers settings that matter (`workers_dev`, `preview_urls`) persist on Cloudflare's side when omitted, so they're written out explicitly rather than left to defaults.
- Worse: Cloudflare API tokens can't be limited to one Worker, so the staging token could also deploy the production Worker. The approval gate protects the production token, not production itself. The API side is stronger here: each environment's VM has its own deploy key, and production's is released only after approval (API repo record 0002). Separate Cloudflare accounts aren't an option with one domain, since a Worker's custom domain must be on a zone in its own account.

## Revisit when

- The app needs server code (a Worker script), for example to inject config or proxy the API.
- A frontend has to live on a domain whose DNS isn't on Cloudflare (Workers custom domains require a Cloudflare zone).
