# 0001: Runtime configuration

Status: accepted, Nov 27, 2026 (merged in #11); updated Nov 30.

## Context

- One build goes to staging, then the same build goes to production on approval (frontend#3, frontend#6). Only the API's address differs between them (API repo record 0004: chaosdesk-api. and staging-chaosdesk-api.).
- Vite bakes `import.meta.env` values in at build time, so using them would mean one build per environment, and production would run a build that staging never tested.
- The app is a static bundle on Cloudflare Workers static assets, with no server code to inject values at request time.
- In single-page-application mode (record 0003), Cloudflare answers a request for a missing file with index.html and 200 OK, so "the request succeeded" doesn't prove the config file exists.

## Options considered

| Option | Verdict | Why |
|---|---|---|
| `/config.json` fetched at startup | Chosen | One build for every environment; the per-environment file is plain data, uploaded beside the build |
| Build-time env vars (`VITE_API_URL`) | Rejected | One build per environment; production runs something staging never tested |
| A Worker injects config into index.html | Rejected | Adds Worker code and a deploy dependency for one value |
| Derive the API host from the page's host (app. → api.) | Rejected | Implicit, breaks in local dev and on preview URLs, and hides the setting rather than recording it |

## Decision

- The app fetches `/config.json` once, before mounting. Nothing mounts until it loads and passes validation.
- Shape: `{ "apiUrl": "https://chaosdesk-api.nleffers.dev" }`. One field. A field is added only when a real per-environment value needs it.
- Validation, each failure with its own message on the page:
  - The request fails outright (offline, DNS failure), so fetch throws instead of returning a response → "config.json could not be loaded", with the error logged to the console.
  - The response is not OK (for example a 404) → "config.json could not be loaded (status N)".
  - The body doesn't parse as JSON (this catches the index.html fallback) → "config.json is missing or not JSON".
  - `apiUrl` is missing, not a string, or not an absolute URL → "config.json: apiUrl is missing or invalid".
  - `apiUrl` isn't https, unless its host is localhost or 127.0.0.1 → "config.json: apiUrl must use https".
- The check is parsing the body, not the Content-Type header, so it doesn't depend on what Cloudflare sends.
- On failure the page shows a plain error in #app and logs details to the console. No retry, no partial app.
- The build contains no config.json. The deploy step adds the environment's copy to the upload.
- Per-environment copies are committed in the repo (`config/staging.json`, `config/production.json`). They're public addresses, not secrets, so they're reviewed in pull requests and versioned with the code. Secrets go in environment variables (API repo record 0002); these aren't secrets.
- Local development: `public/config.json` is git-ignored, and `config.example.json` is committed (pointing at the local API). Vite serves `public/` at `/` in dev. A committed `public/config.json` was rejected: Vite copies `public/` whole into the build, so a forgotten deploy step would leave production quietly pointing at localhost.

## Environments

| | config.json comes from | Notes |
|---|---|---|
| Development | `public/config.json`, git-ignored, copied from `config.example.json` | Served by Vite's dev server |
| Test (Vitest) | None; tests stub `fetch` | The loader is unit-tested against each failure case |
| CI | None | The build artifact must not contain config.json; CI checks that |
| Staging | `config/staging.json`, added at upload (frontend#3) | |
| Production | `config/production.json`, added at upload (frontend#6) | Same build that ran on staging |
| Preview (pull requests) | `config/staging.json`, added at upload (record 0004) | Visual-only: API calls are refused, since previews on *.workers.dev are cross-site (API repo record 0004) |

## Settled while building

Confirmed in frontend#1:

- Caching: the loader fetches config.json with `cache: 'no-store'`, so the browser never reuses a stored copy. This doesn't depend on Cloudflare's default revalidation (`max-age=0, must-revalidate` plus ETag), and no `_headers` rule is needed.
- The loaded config is a frozen, typed object held in a plain module (`src/config.ts`), not Pinia: it never changes after startup, so it doesn't need reactive state.

Confirmed in frontend#2:

- CI check: the CI job fails if `dist/config.json` exists after the build, with an error naming this record. This guards against a `public/config.json` being committed, or a build setting writing one: Vite copies `public/` whole, so it would ship in every build. A developer's own local copy can't reach CI, since it's git-ignored. The first runs' artifacts contained no config.json.

## Consequences

- Better: one tested build is promoted to production; changing the API address is a data change, not a rebuild.
- Worse: one extra request before first paint; the deploy has a step that must not be forgotten (a missing file fails loudly on the page rather than silently); the per-environment copies must stay in step with API repo record 0004's names.

## Revisit when

- More than a few values end up in config, or any of them is secret (secrets never go in config.json; it's public).
- The frontend gets server-side code (a Worker), where injecting config becomes cheap.
