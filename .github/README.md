# matabar

Monorepo for the `matabar.online` stack: GCP foundation, DNS, GitHub
configuration, and the site (Next.js on Cloud Run), managed with OpenTofu and
Terragrunt. The only things made in the Google Cloud console are the Google Auth
Platform configuration and one OAuth client, which no API can create (see
[the console exception](../docs/infrastructure/console-exception.md)).

This repository is public. Its history was rewritten on 2026-11-27 to drop
author email addresses and the retired VM stack's SSH allowlist IPs. Never
commit personal data.

## Layout

The root holds only repo-wide files (`.github/`, `AGENTS.md`, `REVIEW.md`,
`docs/`, `CODEOWNERS`, `flake.nix`, `flake.lock`, `.envrc`, `lefthook.yml`,
`package.json`, `bun.lock`, `nx.json`, `CLAUDE.md`, `project.json`,
`tsconfig.common.json`, `eslint.config.mjs`, `.prettierrc.json`,
`.prettierignore`, `.editorconfig`, `.shellcheckrc`, `.markdownlint-cli2.jsonc`,
`.gitignore`, `.dockerignore`, `.env.example`). This file lives under `.github/`
so that GitHub shows it on the repository home page without making it the
profile README. Each project lives in its own directory with a short README; the
guides live under [`docs/`](../docs/index.md). This file stays a map.

| Path         | Project                                                                                                         | Docs                                                   |
| ------------ | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `infra/`     | GCP project, state bucket, DNS, GitHub settings (OpenTofu + Terragrunt)                                         | [docs/infrastructure](../docs/infrastructure/index.md) |
| `apps/home/` | The site (project `home`): a Next.js app on Bun, built as a container for Cloud Run and serves `matabar.online` | [docs/apps/home.md](../docs/apps/home.md)              |

CI lives in `.github/workflows/`: `pr-checks` runs every check on the affected
projects (see
[Nx and pull request checks](../docs/development/nx-and-checks.md)); `deploy`,
`drift` and `terragrunt-run` plan and apply infra (see
[Plan, deploy and drift](../docs/infrastructure/plan-deploy-drift.md)), and
`deploy` then calls `deploy-home`, which deploys `apps/home` to Cloud Run and is
also dispatched by hand to roll back (see [home](../docs/apps/home.md#deploy));
`branch-cleanup` deletes leftover branches (see
[Branch cleanup](../docs/development/branch-cleanup.md)); `dev-shell-cache`
saves the CI dev shell's cached environment after a flake change on `main` (see
[CI dev shell](../docs/development/nx-and-checks.md#ci-dev-shell)).

Future deployables go under `apps/<name>` and shared code under
`packages/<name>`. A new project adds a directory; nothing existing moves (see
[Adding a project](../docs/development/adding-a-project.md)).

## Documentation

The guides live under [`docs/`](../docs/index.md), grouped by audience:

- [New machine](../docs/getting-started/new-machine.md): install Nix, then set
  up and run the checks.
- [Contributing](../docs/development/contributing.md),
  [Nx and pull request checks](../docs/development/nx-and-checks.md),
  [Adding a project](../docs/development/adding-a-project.md),
  [Git hooks](../docs/development/git-hook.md) and
  [AI agent conventions](../docs/development/ai-agents.md).
- [Infrastructure](../docs/infrastructure/index.md): state, bootstrap, the
  approval gate, DNS, CI identities, Cloud Run, sign-in and what stays outside
  code.
- [home](../docs/apps/home.md), with its shadcn/ui components and theme.

## Contributing

Every non-trivial change starts from a GitHub issue and lands as one pull
request per concern, reviewed against [REVIEW.md](../REVIEW.md), with
Conventional Commits. Agents follow [AGENTS.md](../AGENTS.md). The details are
in [Contributing](../docs/development/contributing.md).

Set up a machine with [New machine](../docs/getting-started/new-machine.md), and
run the checks before pushing as described in
[Nx and pull request checks](../docs/development/nx-and-checks.md#run-the-checks-locally)
(`bun run check` is the short form).
