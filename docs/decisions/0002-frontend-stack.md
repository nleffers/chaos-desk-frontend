# 0002: Frontend stack

Status: accepted, Nov 27, 2026 (merged in #11); updated Nov 30, Dec 1, Dec 3, Dec 4 (twice) and Dec 5 (styling, frontend#45).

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
| Styling: our own hand-written stylesheet | Chosen (Dec 5) | It looked best in a side-by-side mock-up of our real screens (ticket list, ticket, team page) |
| Styling: a classless stylesheet (Pico CSS 2.1.1, Simple.css 2.3.7) | Rejected | Shown in the same mock-up. Pico also centres only `body > main` and makes every select full width, so it would have needed our own rules anyway |
| Styling: Tailwind | Not tried | Not mocked up |
| Styling: a component library (Vuetify, PrimeVue…) | Not tried | Not mocked up |

## Decision

- **Vue 3, Vite, TypeScript**, scaffolded with create-vue.
- **Vue Router.** Sign-up, sign-in, password reset and the ticket list are separate screens, and the password reset email links to its own URL, so the app needs real routes. History mode, which relies on the single-page-app fallback (record 0003) to serve index.html for deep links.
- **Pinia** for shared state that changes: the signed-in user, ticket lists. Not for runtime config, which is a frozen module (record 0001).
- **Vitest** for unit and component tests.
- **ESLint and Prettier, plus Oxlint.** ESLint for correctness, Prettier for formatting, set up together by create-vue so they don't fight. create-vue always adds Oxlint when ESLint is chosen, and it's kept as generated: `npm run lint` runs Oxlint first, then ESLint, and `eslint-plugin-oxlint` turns off the ESLint rules Oxlint already covers, so each rule runs once. Formatting stops being a review topic: `npm run format` writes and `npm run format:check` checks the whole repo, and `.prettierignore` leaves out `docs/`, so the records keep their compact tables.
- **API calls through `fetch`**, wrapped in one small module that prefixes `apiUrl` and sets `credentials: 'include'`. No HTTP client library until something needs one.
- **Dev server on a fixed port.** `server.port: 5173` set explicitly with `server.strictPort: true`, so the port the API's development CORS allowlist depends on is written down in the config, and Vite exits if it's taken instead of quietly moving to a port the allowlist doesn't include. Same principle as config.json validation (record 0001): fail loudly, not quietly.
- **Playwright: not yet.** It arrives with the end-to-end tests, which aren't in week one.
- **Styling: our own stylesheet,** with no CSS framework or component library (frontend#45). Shared rules in `src/assets/` (create-vue's layout), and rules for one screen scoped in that screen's component.

## Versions

Installed Nov 27, 2026 by create-vue 3.24.0 (the lockfile is the record of what's installed): vue 3.5.46, vite 8.4.0, vue-router 5.5.3, pinia 4.1.0, vitest 4.1.12, typescript 6.0.3, vue-tsc 3.3.14, eslint 10.16.0, oxlint 1.82.0, prettier 3.9.6.

create-vue's version ranges, not the latest on npm, set the majors: Vitest 4 rather than 5, TypeScript 6 rather than 7, and Prettier pinned exactly at 3.9.6. They stay as generated until something needs a newer one.

Node: 26, pinned by `.node-version` (containing `26`), the file GitHub's setup-node reads through `node-version-file` (frontend#2), plus `"engines": { "node": "^26" }` in package.json, which matches the pin: any 26.x, not 27 (installed 26.13.1). create-vue needs `^22.18.0 || >=24.12.0`, Vite `^20.19.0 || >=22.12.0`. create-vue generates Node 24 types (`@tsconfig/node24`, `@types/node` 24), and they're kept as generated: they type only the config files and the tests, never the app.

## Environments

| | Uses |
|---|---|
| Development | Everything: Vite dev server, Vitest, ESLint, Prettier |
| Test | Vitest |
| CI (frontend#2) | Lint, format check, type check, Vitest, build |
| Staging, production, preview | Only the built static files; no Node at runtime |

## Settled while building

Confirmed in frontend#1:

- TypeScript: create-vue installs TypeScript 6 with vue-tsc 3, not TypeScript 7, and the type check passes, so the app stays on 6. create-vue's `--tsgo` option (the native compiler through a bridge package) wasn't used.
- The test type check: create-vue's `tsconfig.vitest.json` sets `"lib": []` and takes its built-ins from `@types/node`, which brings in only ES2020. It's set to `["ES2022"]` to match the app, because the config loader uses `Error` `cause` (ES2022), and the tests run on Node 26.
- Demo code: create-vue's `--bare` option drops the example components but keeps the counter store, so the store was deleted after scaffolding.

Confirmed in frontend#4:

- The API wrapper is `src/api.ts`. `apiRequest(method, path, body)` puts `apiUrl` in front of the path, always sends `credentials: 'include'`, and sends JSON with `Content-Type` only when there's a body (so a GET needs no preflight). A non-2xx response throws an `ApiError` carrying the status, the API's own message, and an invalid sign-up's list of errors. A failed connection is status 0, "Can't reach the server".
- The signed-in user and company live in a Pinia store, `auth`, which mirrors what `GET /session` last said; a 401 means signed out. Sign-out clears it even when the API answers 401, since the session had already ended.
- Routes: `/` (signed in only), `/sign-in` and `/sign-up` (signed out only); unknown paths go to `/`. Each screen is loaded on demand. A navigation guard asks `GET /session` once, on the first navigation; if the API can't be reached, the app carries on as signed out.
- Password reset (after the API's endpoints, API repo api#15): `/forgot-password` (signed out only) asks for the email and shows the API's message, which is the same for any address. `/reset-password` is open to anyone, so a link opened in a signed-in tab isn't redirected away. It reads the token from the `#` part of the link, then removes it from the address bar and history. Success goes to `/sign-in` with a notice; the API has ended every session, so the tab is treated as signed out. A link the API refuses (invalid or expired) replaces the form with a link to request a new one.

Confirmed in frontend#5:

- The ticket list is a Pinia store, `tickets`, loaded from `GET /tickets` and shown at `/`. The screen shows "Loading…" on every visit until the list arrives, so an older list is never shown as current. It shows "No tickets yet." when the list is empty, and the API's message if loading fails.
- A 401 from a call means the session ended on the server: the screen clears both stores and goes to `/sign-in`. Sign-out also clears the ticket list, so the next company to sign in on that tab never sees the previous one's.

Confirmed in frontend#31:

- Ticket detail is `/tickets/:id` (signed in only), and each row on the list links to it. The id must be digits; any other goes home like an unknown path.
- The ticket is held by its screen, not a store: only that screen uses it. The `tickets` store fetches it (`fetchOne`), so screens still reach the API only through stores. The screen shows "Loading…" on every visit and when the id changes, and only the newest request may fill it.
- A failed load shows the API's message, as the list does; for a missing ticket, or another company's, that's "That ticket doesn't exist." A 401 clears both stores and goes to `/sign-in` (`src/session.ts`, shared with the list).
- Message bodies are shown as text, never as HTML, with their line breaks kept (`white-space: pre-wrap`).

Confirmed in frontend#32:

- The reply form is on the ticket screen, under the conversation. The `tickets` store sends it (`reply`), and the screen appends the message the API returns, without reloading the ticket. The button is disabled while a reply is on its way; "Reply sent." follows success. A refusal shows the API's message and keeps the text in the box; a 401 goes to `/sign-in` as on loading.
- A draft belongs to its ticket: an id change empties the box, and a reply that finishes after the screen moved on isn't added to the new ticket.

Confirmed in frontend#33:

- The list shows each ticket's status and assignee ("Unassigned" when nobody), and links to a new-ticket form at `/tickets/new` (signed in only).
- On the ticket screen, status and assignee are two selects that save as soon as a value is picked (`PATCH /tickets/:id`, sending only that key), with "Saved." or the API's message. A refused change goes back to the saved value by itself, because Vue checks a bound `value` against the page on every redraw (Vue 3.5.46's `patchProps`). If the company's people can't load, the assignee shows as text and status still works.
- The company's people come from a `people` store (`GET /users`), returned, not kept, like a single ticket, so sign-out has nothing more to clear.
- The new-ticket form sends the customer's address and name, subject, message and an optional assignee ("Unassigned" sends none), then goes to the new ticket. Errors from the API show together, and the fields keep what was typed.

Confirmed in frontend#34:

- `/team` (signed in only, linked from the home header) lists the company's active people for everyone. Admins also see pending invitations, each with when it was sent and Resend and Cancel buttons, and an invite form (email address, and Agent or Admin). An agent's page never asks for invitations, since the API would answer 403. The `people` store gained the four invitation calls, still returned, not kept.
- Inviting adds the row, clears the form and says who was invited; a refusal ("That email address is already in use.") keeps the fields. Resending updates the sent time; cancelling removes the row. While one is on its way, every Resend and Cancel is disabled. A 404 means the invitation already went (cancelled elsewhere, or accepted), so the list reloads.
- `/accept-invitation` (open to anyone) reads the token from the `#` and removes it from the address bar and history, as the reset page does. Success goes to `/sign-in?invited=1`, which says the account is ready. No token, or a link the API refuses, swaps the form for a message saying an admin can send a new invitation; a refused password keeps the form.
- Accepting in a tab signed in as someone else stays on the page and says so, with a Sign out button, since sign-in is for signed-out visitors and would bounce home. The API ends no sessions on accepting, so the auth store leaves this tab's session alone.

Confirmed in frontend#35:

- On `/team`, an admin's People list has, per person, a Role select (Agent/Admin) that saves on change (`PATCH /users/:id`) and a Deactivate button; a Deactivated section lists who and when (`GET /users?deactivated=1`) with Reactivate. A change moves the person between the lists and says what happened. The API's refusal, like "A company needs at least one active admin.", shows in the People section and the select goes back by itself (Vue re-checks a bound `value` on every redraw). While any change is on its way, every role select and button that makes one is disabled; a 404 reloads both lists. Agents keep the plain list and never ask for the deactivated people.
- Changing yourself: demoting yourself re-reads `GET /session`, so the admin parts of the page go away at once; deactivating yourself asks first (it signs you out everywhere) and then goes to sign-in, since the API has deleted that session. Deactivating someone else asks nothing: reactivating undoes it.
- `User` gains an optional `deactivated_at`: the people endpoints send it, `GET /session` doesn't. The `people` store gained `fetchDeactivated`, `changeRole`, `deactivate` and `reactivate`, still returned, not kept.

Confirmed in frontend#36:

- "Sign out everywhere" sits beside Sign out in the home header for every user (`DELETE /session` with `everywhere: true`), then clears the ticket list and goes to sign-in, like Sign out.
- Admins reach a person's sessions from a Sessions link on the team page: `/team/:userId/sessions` (signed in only, loaded on demand). Each line shows a browser label ("Chrome on macOS", the raw user agent on hover), the address, when it signed in and when it was last seen, and "(this session)" for the one in use; End per session and End all. Ending someone else's asks nothing; anything that ends this browser's own session asks first, then goes to sign-in. After an end the list reloads; a 404 reloads too; an agent who opens the address sees the API's 403 message.
- The browser label is a small hand-written function in `format.ts`, checked in MDN's order (Edge, Opera, Firefox, Chrome, then Safari, since the later ones' tokens appear in the earlier ones' strings), with "Unknown browser" for anything else. Chrome freezes its platform string, so only the operating system's name is shown. MDN warns user-agent detection is unreliable; it's used for display only.

Confirmed in frontend#45:

- `src/assets/base.css` holds the variables (colours, spacing, type, radius, widths) and element defaults; `src/assets/main.css` imports it and holds what several screens share (page width, buttons, fields, forms, lists as rows, alert and status messages); `main.ts` imports `main.css` first, as create-vue does. HomeView (the header bar) and TicketView (the status bar, message cards and a full-width reply form) add scoped rules.
- The selectors are elements, roles and aria labels, not classes, and no template changed. The tests didn't change either: Vitest doesn't process CSS by default (`css: { include: [] }`).
- A dark palette follows the operating system's setting (`prefers-color-scheme`). Text is at least 4.5:1 and field borders at least 3:1 against their backgrounds, in both palettes (WCAG AA).
- The build emits one stylesheet linked from `index.html`, plus a small one with each screen that has scoped rules, loaded with that screen. All are hashed, under the `/assets/*` cache rule (record 0003).
- CSS's `+` ignores text between elements, so a shared `button + button` gap also widened "Resend · Cancel"; it's scoped to the home header, the one place two buttons touch.
- Checked by headless Chrome screenshots of every screen at 1024 and 390 pixels wide, light and dark: the signed-out screens with no API, the signed-in ones against the API on a throwaway database.

Confirmed in frontend#48:

- The ticket list loads 50 tickets at a time, newest first (`GET /tickets?limit=50`, API repo api#97). `limit` is always sent, since the API pages only when asked until API repo api#104. The `tickets` store keeps the API's `next_before` as `nextBefore`; `loadOlder` asks `&before=<nextBefore>` and adds the page below. An answer without `next_before` counts as the end.
- Moving through the list is a "Load older tickets" button under it (Nick, Dec 9), shown while `nextBefore` isn't null. While a page is on its way it's disabled and reads "Loading…". A failed page shows the API's message under it and keeps the list already shown; a 401 goes to sign-in as on the first load. New tickets appear on the next visit, as before.
- The store drops an answer that left before the latest `load` or `clear`, so a page arriving after sign-out or a reload never lands in the list. That also covers the first page, which could refill a cleared list before.

## Consequences

- Better: official, widely documented tools; each piece is small enough to explain; one scaffold sets up lint, format and tests consistently.
- Worse: several majors are recent (Vite 8, vue-router 5, Pinia 4), so answers found online may describe older versions.
- Worse: two linters to configure. A rule turned off in one may still run in the other.
- Styling: no dependency to update; the markup was already semantic, so the stylesheet needs no classes; every rule is ours to read and explain. Worse: every new screen's look is ours to write, and nothing checks it automatically (the tests don't see CSS).

## Revisit when

- The app needs server rendering or server code, for SEO or for injecting config.
- The React portal arrives and shared code between the two frontends starts to matter.
