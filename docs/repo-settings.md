# GitHub repo settings

These settings live in GitHub, not in the code, so this file is the only record of them.

## In place

### Dependabot (frontend#18, set 2026-12-01)

Settings → Security and quality → Advanced Security.

- **Dependabot alerts: on.** A package in `package-lock.json` or a workflow action with a known advisory shows up under the Security tab.
- **Dependabot security updates: on.** For each alert, Dependabot tries to open a pull request that moves the package to a fixed version. It needs alerts on.
- **Version updates** are configured in [`.github/dependabot.yml`](../.github/dependabot.yml):
  - npm is checked weekly, with major versions ignored, and every minor and patch update comes in one pull request.
  - GitHub Actions are checked weekly, with majors kept: actions are pinned to major tags like `@v7`, so only a major release moves them.
  - Major npm upgrades are done by hand.

Workflow runs started by Dependabot get a read-only `GITHUB_TOKEN` and no Actions secrets. The `build-and-test` job uses none, so Dependabot pull requests are tested like any other.

**Alerts left open on purpose (2026-12-01).** Three moderate alerts, two on `minimatch` and one on `glob`, come from `@vue/test-utils` → `js-beautify`, used only in tests. Every package in that chain is at its latest version, and `js-beautify` doesn't allow the fixed `editorconfig` or `glob` yet, so there's no update to take. They're below CI's `npm audit --audit-level=high` threshold. They stay open until `js-beautify` allows the fixed versions.

**Alerts dismissed by GitHub.** GitHub's preset rule "Dismiss low impact issues for development-scoped dependencies" is on by default for public repos. It dismisses npm development-only alerts it judges unlikely to be exploitable. It dismissed the high `ws` alert (GHSA-37g9-w4hg-h9qr) on 2026-12-01. CI's `npm audit` still counts dismissed advisories, so that one failed CI anyway. An `overrides` entry in `package.json` (#25) fixed it by moving `ws` under `miniflare` to 8.23 or later. It was removed on 2026-12-15: `wrangler` 4.173.1 ships `miniflare` 5.20261208.1, which requires `ws` 8.23.1 itself.

### Secret scanning

Secret scanning and push protection are on.

### Environments

- `staging` (frontend#3): holds `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Only the `deploy-staging` job uses it. It has no protection rules and no branch restriction.
- `production` (frontend#6, created 2026-12-02): holds its own `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Only the `deploy-production` job uses it. **Required reviewer: you**, with "prevent self-review" off (on, it would block every deploy on a one-person project). Deployment branches: `main` only. Its secrets reach the job only after you approve. Cloudflare tokens can't be limited to one Worker, though, so this protects the token, not the Worker itself (record 0003).

### Visibility and merging

- The repo is public on purpose, so it can be shown to recruiters and interviewers. Treat every CI log and build artifact as public.
- Head branches are deleted automatically after a merge.

## Not in place

- **No branch ruleset on `main`.** Nothing stops a merge when CI fails, including on a Dependabot pull request. The API repo has a ruleset that requires its CI checks.
