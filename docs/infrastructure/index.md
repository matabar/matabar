# infrastructure

OpenTofu and Terragrunt configuration for the `matabar.online` stack. Terragrunt
runs through Nx (`nx run infra:tg`, from the repository root, with
`--working-dir live/...` relative to `infra/`, or `infra:bootstrap-plan|apply`
for the bootstrap units) or, in CI, through `infra:plan` and `infra:apply`;
paths below that start with `infra/` are relative to the repository root.

This directory creates the GCP project, the remote state bucket, Cloud DNS for
`matabar.online`, the Cloud Run service and domain mappings, sign-in (Identity
Platform), the Firestore database, the project's monthly billing budget, and the
GitHub settings of this very repository (branch rules, the `production`
environment). It does not run a virtual machine. It replaces the former
`matabar/personal-infra` and `matabar/matabar.online` repositories. The site
lives in [`apps/home`](../apps/home.md), a Next.js app that runs on Cloud Run.

This repository is public. Its history was rewritten on 2026-11-27 to drop
author email addresses and the retired VM stack's SSH allowlist IPs. The former
repositories, including the private archive, have been deleted.

## Directory structure

- `infra/root.hcl`: Root configuration. Generates the remote state backend (GCS)
  and keeps Terragrunt from copying a module's lock file into the unit directory
  ([Nx and pull request checks](../development/nx-and-checks.md), "Provider lock
  files").
- `infra/provider-mirror.sha256`: the SHA-256 pins of the fork's provider zips,
  installed from `infra/.provider-mirror/` (gitignored; see
  [GitHub repositories](github-repositories.md#installing-the-forks-provider)).
- `infra/modules/`: Reusable OpenTofu modules, organized by cloud provider.
  - `infra/modules/gcp/project`: GCP project, API enablement, and Firebase on
    the project
  - `infra/modules/gcp/storage-bucket`: Versioned GCS bucket (used for Terraform
    state)
  - `infra/modules/gcp/dns-zone`: Public Cloud DNS zone, DNSSEC, and record sets
  - `infra/modules/gcp/github-wif`: Workload Identity Federation for GitHub
    Actions
  - `infra/modules/gcp/artifact-registry`: Docker repository with cleanup
    policies and writer members
  - `infra/modules/gcp/cloud-run-service`: Cloud Run v2 service that scales to
    zero, optionally public
  - `infra/modules/gcp/cloud-run-domain-mapping`: Cloud Run domain mapping
    (preview feature)
  - `infra/modules/gcp/project-checks`: read-only `check` blocks for project
    settings no CI unit manages (today the enabled API set)
  - `infra/modules/gcp/identity-platform`: Identity Platform (Google sign-in
    only), the OAuth client secret container, and the browser API key
  - `infra/modules/gcp/firestore`: Firestore Native database with point-in-time
    recovery and delete protection, TTL policies, and a deny-all security rules
    release
  - `infra/modules/gcp/billing-budget`: monthly billing budget for one project,
    with alerts at fractions of actual and forecast spend
  - `infra/modules/github/repos`: This repository: vulnerability alerts, branch
    rules, and the `production` and `github-plan` environments
  - `infra/modules/github/fork`: a fork of another repository under the
    provider's owner, with its merge, Actions and branch settings
- `.github/workflows/`: `pr-checks` (every check on the affected projects, plus
  the infra plan; see
  [Nx and pull request checks](../development/nx-and-checks.md)), `deploy` (plan
  and gated apply on `main`, then the app deploy), `drift` (daily plan),
  `terragrunt-run` (shared plan/apply) and `deploy-home` (builds and deploys the
  app, called by `deploy` or dispatched to roll back; see
  [home](../apps/home.md#deploy)). See
  [Plan, deploy and drift](plan-deploy-drift.md).
- `infra/live/`: Live infrastructure configurations.
  - `infra/live/prod/env.hcl`: Project id, billing account, and organization
    parent
  - `infra/live/prod/gcp/provider.hcl`: Generated Google provider block
  - `infra/live/prod/gcp/europe-west4/region.hcl`: the one region of every unit
    (Cloud Run domain mappings are not offered in `europe-west3`)
  - `infra/live/prod/gcp/europe-west4/bootstrap/tfstate/`: GCS state bucket
    (local backend)
  - `infra/live/prod/gcp/europe-west4/projects/matabar-prod/project/`: GCP
    project (local backend, bootstrap tier)
  - `infra/live/prod/gcp/europe-west4/bootstrap/github-wif/`: GitHub Actions
    identities (plan, apply, app deploy; local backend)
  - `infra/live/prod/gcp/europe-west4/projects/matabar-prod/dns/matabar-online/`:
    `matabar.online` zone
  - `infra/live/prod/gcp/europe-west4/projects/matabar-prod/project-checks/`:
    drift check of the enabled APIs (no resources)
  - `infra/live/prod/gcp/europe-west4/projects/matabar-prod/identity-platform/`:
    sign-in for `matabar.online` (Identity Platform is global; the unit sits
    with the other project-wide units)
  - `infra/live/prod/gcp/europe-west4/projects/matabar-prod/firestore/`: the
    Firestore `(default)` database of Accounts
  - `infra/live/prod/gcp/europe-west4/projects/matabar-prod/billing-budget/`:
    the project's monthly budget on the billing account (see
    [Billing budget](billing-budget.md))
  - `infra/live/prod/gcp/europe-west4/projects/matabar-prod/artifact-registry/`:
    Docker repository `home`
  - `infra/live/prod/gcp/europe-west4/projects/matabar-prod/cloud-run/home/`:
    Cloud Run service `home`
  - `infra/live/prod/gcp/europe-west4/projects/matabar-prod/cloud-run/apex-domain/`
    and `www-domain/`: domain mappings for `matabar.online` and
    `www.matabar.online`
  - `infra/live/prod/github/repos/`: this repository's settings, branch rules,
    production environment
  - `infra/live/prod/github/terraform-provider-github/`: the owner's fork of the
    GitHub provider (owner-applied, never in CI; see
    [GitHub repositories](github-repositories.md#the-provider-fork))
