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

**Alerts with no fix to take.** Sometimes an alert's fixed version is out of reach: a package that depends on the vulnerable one, often through a test tool, doesn't allow the fixed version yet, and the only way there would be a downgrade. Then:

- **Dependabot's security update can't make a pull request.** Its job ends with `update_not_possible` and shows as a failed "Dependabot Updates" run in Actions. It runs again when `main` changes or a new advisory comes out, and fails the same way. A failed run like that is this, not a problem with the repo.
- **The alert stays open, and nothing needs doing.** Once an update makes the fix reachable, the weekly version-update pull request or a security update brings it in, and GitHub closes the alert as fixed.
- **CI's `npm audit --audit-level=high` fails only on high or critical advisories.** One of those with no fix to take needs a decision by hand, as the `ws` alert below did.

The Security tab, or `npm audit`, lists the current ones.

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
