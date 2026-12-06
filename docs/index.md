# Documentation

Guides for the `matabar.online` monorepo, grouped by audience, also served at
[matabar.online/docs](https://matabar.online/docs). Each project keeps a short
README that links here. Agent rules stay at the repository root
([AGENTS.md](../AGENTS.md), [REVIEW.md](../REVIEW.md)).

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
- [Firebase service account and Hosting permissions](infrastructure/firebase-service-account.md)
- [Cloud Run service](infrastructure/cloud-run-service.md)
- [The one console exception](infrastructure/console-exception.md)
- [Outside code: one-time facts and decisions](infrastructure/outside-code.md)
- [Sign-in (`identity-platform`)](infrastructure/sign-in.md)
- [Plan, deploy and drift](infrastructure/plan-deploy-drift.md)

## Apps and packages

- [home](apps/home.md): the site, sign-in, deploy and roll back.
- [Docs theme and navigation](apps/docs-theme.md): how the planned Fumadocs docs
  share the site's theme, fonts, navigation and hosting.
- [auth](packages/auth.md): `@workspace/auth`, session cookie verification.
- [ui](packages/ui.md): `@workspace/ui`, shared shadcn/ui components.
