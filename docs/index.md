# Documentation

Monorepo for the `matabar.online` stack: GCP foundation, DNS, GitHub
configuration, and the site (Next.js on Cloud Run), managed with OpenTofu and
Terragrunt. The guides below are grouped by audience and also served at
[matabar.online/docs](https://matabar.online/docs). Each project keeps a short
README that links here. Agent rules stay at the repository root
([AGENTS.md](../AGENTS.md), [REVIEW.md](../REVIEW.md)).

The only things made in the Google Cloud console are the Google Auth Platform
configuration and one OAuth client, which no API can create (see
[the console exception](infrastructure/console-exception.md)).

This repository is public. Its history was rewritten on 2026-11-27 to drop
author email addresses and the retired VM stack's SSH allowlist IPs. Never
commit personal data.

## Layout

The root holds only repo-wide files (`.github/`, `AGENTS.md`, `REVIEW.md`,
`docs/`, `CODEOWNERS`, `flake.nix`, `flake.lock`, `.envrc`, `lefthook.yml`,
`package.json`, `bun.lock`, `nx.json`, `CLAUDE.md`, `project.json`,
`tsconfig.common.json`, `eslint.config.mjs`, `.prettierrc.json`,
`.prettierignore`, `.editorconfig`, `.shellcheckrc`, `.markdownlint-cli2.jsonc`,
`.gitignore`, `.dockerignore`, `.env.example`). The repository has no README
file at the root, under `.github/` or under `docs/`: GitHub would show it on the
owner's profile, so this page is the overview (issue #427). Each project lives
in its own directory with a short README.

| Path         | Project                                                                                                         | Docs                                      |
| ------------ | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `infra/`     | GCP project, state bucket, DNS, GitHub settings (OpenTofu + Terragrunt)                                         | [infrastructure](infrastructure/index.md) |
| `apps/home/` | The site (project `home`): a Next.js app on Bun, built as a container for Cloud Run and serves `matabar.online` | [home](apps/home.md)                      |

CI lives in `.github/workflows/`: `pr-checks` runs every check on the affected
projects (see [Nx and pull request checks](development/nx-and-checks.md));
`deploy`, `drift` and `terragrunt-run` plan and apply infra (see
[Plan, deploy and drift](infrastructure/plan-deploy-drift.md)), and `deploy`
then calls `deploy-home`, which deploys `apps/home` to Cloud Run and is also
dispatched by hand to roll back (see [home](apps/home.md#deploy));
`branch-cleanup` deletes leftover branches (see
[Branch cleanup](development/branch-cleanup.md)); `dev-shell-cache` saves the CI
dev shell's cached environment after a flake change on `main` (see
[CI dev shell](development/nx-and-checks.md#ci-dev-shell)).

Future deployables go under `apps/<name>` and shared code under
`packages/<name>`. A new project adds a directory; nothing existing moves (see
[Adding a project](development/adding-a-project.md)).

## Contributing

Every non-trivial change starts from a GitHub issue and lands as one pull
request per concern, reviewed against [REVIEW.md](../REVIEW.md), with
Conventional Commits. Agents follow [AGENTS.md](../AGENTS.md). The details are
in [Contributing](development/contributing.md). Set up a machine with
[New machine](getting-started/new-machine.md), and run the checks before pushing
as described in
[Nx and pull request checks](development/nx-and-checks.md#run-the-checks-locally)
(`bun run check` is the short form).

## Getting started

- [New machine](getting-started/new-machine.md): what to install, then the setup
  commands.

## Development

- [Contributing](development/contributing.md): intent issues, pull requests,
  review, branches and commits.
- [Nx and pull request checks](development/nx-and-checks.md): targets, affected
  detection and the local check commands.
- [Adding a project](development/adding-a-project.md)
- [Git hooks](development/git-hook.md)
- [Branch cleanup](development/branch-cleanup.md): how leftover branches are
  deleted.
- [AI agent conventions](development/ai-agents.md): rules, hooks, skills and
  subagents.

## Infrastructure and operations

Start with the [overview](infrastructure/index.md).

- [State backend](infrastructure/state-backend.md)
- [Project identity](infrastructure/project-identity.md)
- [Bootstrap and cutover](infrastructure/bootstrap.md)
- [Approval gate](infrastructure/approval-gate.md)
- [GitHub repositories](infrastructure/github-repositories.md)
- [DNS](infrastructure/dns.md)
- [GitHub Actions identity](infrastructure/github-actions-identity.md)
- [Cloud Run foundation](infrastructure/cloud-run-foundation.md)
- [Sign-in foundation](infrastructure/sign-in-foundation.md)
- [Firestore](infrastructure/firestore.md)
- [Billing budget](infrastructure/billing-budget.md)
- [Firebase service account and Hosting permissions](infrastructure/firebase-service-account.md)
- [Cloud Run service](infrastructure/cloud-run-service.md)
- [The one console exception](infrastructure/console-exception.md)
- [Outside code: one-time facts and decisions](infrastructure/outside-code.md)
- [Sign-in (`identity-platform`)](infrastructure/sign-in.md)
- [Plan, deploy and drift](infrastructure/plan-deploy-drift.md)

## Apps

- [home](apps/home.md): the site, sign-in, deploy and roll back.
- [Docs theme and navigation](apps/docs-theme.md): how the planned Fumadocs docs
  share the site's theme, fonts, navigation and hosting.
