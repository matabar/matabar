---
name: ci-workflow
description:
  Add, change or remove a GitHub Actions workflow, job, step, composite action
  or CI script under .github/ in this repository (a new check job, a new
  workflow step, a new or bumped action, a change to a credentialed job or the
  deploy workflow). Walks the repository's CI rules in the docs/ pages that
  AGENTS.md names, then runs the checks that cover .github/.
when_to_use:
  Use when asked to "add a CI job", "add a workflow step", "add a GitHub
  Action", "add a check to the PR checks", "change the deploy workflow", "add a
  script for CI", or to edit any file under .github/workflows/, .github/actions/
  or .github/scripts/.
---

# Adding or changing a CI workflow

This skill is a checklist, not a rulebook. The rules live in the `docs/` pages
named below and in `AGENTS.md`, "CI", which keeps a one-line summary of the
invariants; read the sections and pages it names and follow them as written. If
this list and those files disagree, the files win. Change a rule there, not
here; update this list only when a page or section it names moves or is renamed,
in the same pull request.

## 1. Read the rules first

- `AGENTS.md`, "CI": the invariants every task keeps.
- `docs/development/nx-and-checks.md`, "Workflow rules": every bullet applies
  ("Use published actions", "No inline logic", "Local actions", "Adopting an
  action", "Credentialed jobs" and "Tools"). The same page describes the pull
  request checks: the `checks` and `changes` jobs, affected detection,
  concurrency, the `ci` job and its `allowed-skips`.
- `docs/infrastructure/plan-deploy-drift.md`: unit selection, the Deploy
  workflow and its destroy guard, and "Nx in credentialed jobs" (the numbered
  rules).
- `AGENTS.md`, "Code Style & Conventions", "Local checks": every task is an Nx
  target. `docs/development/nx-and-checks.md`: the targets of each project and,
  under "Outside Nx", the complete list of what stays outside Nx (a new script
  outside Nx is added there).
- `AGENTS.md`, "Workflow & Git" (branch, scope `ci`, one concern per pull
  request) and "Secrets" / "Public repository".
- `docs/infrastructure/github-actions-identity.md`; `docs/apps/home.md`,
  "Checks", "Deploy" and "Roll back", for the workflow you touch.

## 2. Decide what kind of change it is

- A check that also runs locally: an Nx target in the project's `project.json`
  first, then the target added to the one Nx call of the `checks` job
  (`AGENTS.md`, "Local checks", and `nx-and-checks.md`, "A new check target").
  The command lives in the target, not the workflow.
- Glue that has no published action: a script under `.github/scripts/` or a
  composite action under `.github/actions/` (`nx-and-checks.md`, "No inline
  logic", "Local actions"). Prefer configuring an existing published action
  (`nx-and-checks.md`, "Use published actions").
- A job that runs Nx with cloud credentials or a GitHub App token: every rule in
  "Nx in credentialed jobs" (`plan-deploy-drift.md`) applies, in order.
- `deploy-home.yml`: its file name is part of the deploy identity's trust
  (`docs/apps/home.md`, "Deploy"); renaming or splitting it needs a
  bootstrap-tier `github-wif` apply by the owner.

## 3. Write it

Check each item against the rule it names; do not restate the rule in comments.

- Each new action is pinned to a full commit SHA with a version comment, so the
  `github-actions` entry in `.github/dependabot.yml` can keep it current; that
  holds in a workflow and in a composite action under `.github/actions/`
  (`nx-and-checks.md`, "Adopting an action").
- Job `permissions` are minimal; secrets and cloud credentials go only to the
  official action for that purpose (`nx-and-checks.md`, "Adopting an action").
- No multi-line `run`, no inline `actions/github-script` code, no shell `||`
  fallbacks in a step; expressions in `env` and `with` are fine
  (`nx-and-checks.md`, "No inline logic").
- Nx runs as `bun --bun nx ...`, never `npx` or `bunx`; tools come from
  `flake.lock` through the dev shell that the `dev-shell` composite loads
  (directly, or through `dev-shell-nx`), not a hand-written list
  (`nx-and-checks.md`, "Tools").
- A new uncredentialed check target joins the one Nx call of the `checks` job
  rather than a job of its own (`nx-and-checks.md`, "A new check target"). Every
  new job goes in the `needs` of the final `ci` job, and in its `allowed-skips`
  only if it may skip (`conventions` may not). `ci` stays the only required
  check; never add a job name to the ruleset's `required_checks` (`AGENTS.md`,
  "Required check"; `nx-and-checks.md`).
- Only `plan-comment` writes to the pull request, and fork pull requests get no
  credentials (`nx-and-checks.md`).
- Unit selection stays Terragrunt's Git filter; never add path filters or
  hand-written selection (`plan-deploy-drift.md`, "Unit selection").
- A new `apps/<name>` or `packages/<name>` project adds its scope to `AGENTS.md`
  and to the `conventions` job's `scopes` together (`AGENTS.md`, "Commit
  scopes"); a new tool pin follows `nx-and-checks.md`, "Tools".

## 4. Document

Update the `docs/` page that describes the workflow
(`docs/development/nx-and-checks.md` for the PR checks,
`docs/infrastructure/plan-deploy-drift.md` for plan, apply and drift,
`docs/apps/home.md` for deploy) in the same pull request, and `AGENTS.md` if a
convention changed (`AGENTS.md`, "Documentation").

## 5. Run the checks

A change under `.github/workflows`, `.github/actions`, `.github/scripts` or to
`.github/dependabot.yml` is a shared input (`ciConfig` in `nx.json`), so it
affects every project. From the repository root:

```bash
bun run check
.github/scripts/check-nx-config.sh
```

`bun run check` runs the affected targets of every project; `check-nx-config.sh`
is the `nx.json` check of the `dev-shell-nx` composite (it must not run Nx).
Workflow syntax and job wiring are only exercised on the pull request: read
every job of the `ci` run, not only the `ci` result, and confirm a new job ran
or was skipped for the reason you expect. Fix a failing check in the change, not
in the check. These checks and review are the backstop; this skill is advisory.
