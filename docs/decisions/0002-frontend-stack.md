# 0002: Frontend stack

Status: proposed, Nov 27, 2026.

## Context

- The Vue app is the agents' app: sign-up, sign-in, password reset, the ticket list and, later, ticket detail (frontend#4, frontend#5). Customers come later through a separate React portal (API repo record 0005).
- It's a static bundle with no server code, hosted on Cloudflare Workers static assets (record 0003), configured at runtime by `/config.json` (record 0001).
- It talks to the API with cookie sessions across sibling subdomains, so every API call sends `credentials: 'include'` (API repo records 0004 and 0005).
- The stack is chosen for what you can explain in an interview, built in about two weeks of evenings.

## Options considered

| Option | Verdict | Why |
|---|---|---|
| Vue 3 + Vite + TypeScript, scaffolded with create-vue | Chosen | The official scaffold; generated config you own and can read; Vite's dev server serves `public/` as record 0001 needs |
| React | Rejected for this app | Vue is the stack you know best, so the new learning goes into production work; React gets its own project (the customer portal, then project C) |
| Nuxt | Rejected | Built around server rendering and its own server; the app is a static bundle behind runtime config, so most of Nuxt goes unused |
| Plain JavaScript | Rejected | API response shapes and config are exactly where types catch mistakes; the cost is small with create-vue |

## Decision

- **Vue 3, Vite, TypeScript**, scaffolded with create-vue.
- **Vue Router.** Sign-up, sign-in, password reset and the ticket list are separate screens, and the password reset email links to its own URL, so the app needs real routes. History mode, which relies on the single-page-app fallback (record 0003) to serve index.html for deep links.
- **Pinia** for shared state that changes: the signed-in user, ticket lists. Not for runtime config, which is a frozen module (record 0001).
- **Vitest** for unit and component tests.
- **ESLint and Prettier.** ESLint for correctness, Prettier for formatting, set up together by create-vue so they don't fight. Formatting stops being a review topic.
- **API calls through `fetch`**, wrapped in one small module that prefixes `apiUrl` and sets `credentials: 'include'`. No HTTP client library until something needs one.
- **Dev server on a fixed port.** `server.port: 5173` set explicitly with `server.strictPort: true`, so the port the API's development CORS allowlist depends on is written down in the config, and Vite exits if it's taken instead of quietly moving to a port the allowlist doesn't include. Same principle as config.json validation (record 0001): fail loudly, not quietly.
- **Playwright: not yet.** It arrives with the end-to-end tests, which aren't in week one.

## Versions

Current on npm, Nov 27, 2026 (create-vue picks its own; the lockfile records what was installed): create-vue 3.24.0, vue 3.5.46, vite 8.4.0, vue-router 5.5.3, pinia 4.1.0, vitest 5.1.2, typescript 7.0.2, eslint 10.16.0, prettier 3.10.1.

Node: 26, pinned by `.node-version` (containing `26`), the file GitHub's setup-node reads through `node-version-file` (frontend#2), plus `engines` in package.json requiring Node 26 (installed 26.13.1). create-vue needs `^22.18.0 || >=24.12.0`, Vite `^20.19.0 || >=22.12.0`.

## Environments

| | Uses |
|---|---|
| Development | Everything: Vite dev server, Vitest, ESLint, Prettier |
| Test | Vitest |
| CI (frontend#2) | Lint, format check, type check, Vitest, build |
| Staging, production, preview | Only the built static files; no Node at runtime |

## Proposed details

To confirm while building:

- TypeScript 7 is the new native compiler. Check that create-vue's type check (`vue-tsc`) works with it; if not, stay on what create-vue installs.
- The generated demo components and counter store are deleted right after scaffolding.

## Consequences

- Better: official, widely documented tools; each piece is small enough to explain; one scaffold sets up lint, format and tests consistently.
- Worse: several majors are recent (Vite 8, vue-router 5, Pinia 4, TypeScript 7), so answers found online may describe older versions.

## Revisit when

- The app needs server rendering or server code, for SEO or for injecting config.
- The React portal arrives and shared code between the two frontends starts to matter.
