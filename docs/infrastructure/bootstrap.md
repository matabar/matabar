# Bootstrap and cutover

The stack is live: the bootstrap units are applied, and CI applies the rest (see
[Plan, deploy and drift](plan-deploy-drift.md)). This page is the owner's
runbook for the bootstrap tier, which only the owner applies, from the machine
that holds its state, and for rebuilding the stack from nothing. The sections
that start from `gcloud auth login` describe a rebuild; on the live project use
the manual Terragrunt commands below. On a rebuild, the Deploy workflow on
`main` fails until the steps below are done; re-run it at the end.

Get OpenTofu, Terragrunt, TFLint and Trivy from the dev shell (`nix develop` at
the repository root, or direnv with nix-direnv; `flake.nix` defines them and
`flake.lock` pins the versions; any other install that puts them on the `PATH`
works too). Install the Git hooks (see [Git hooks](../development/git-hook.md)).
Then:

```bash
gcloud auth login
gcloud auth application-default login
```

Do not set an Application Default Credentials quota project until some project
exists. If project creation fails because an API has no quota project, and you
already have a different GCP project, run
`gcloud auth application-default set-quota-project EXISTING_PROJECT_ID` and
apply again.

`org_id` and `folder_id` in `infra/live/prod/env.hcl` are null, so the project
is created with no organization parent. That matches a personal Google account.
If the account is inside Cloud Identity or Workspace and the organization
forbids parentless projects, set exactly one of `org_id` or `folder_id`. Inside
an organization the identity also needs `roles/resourcemanager.projectCreator`.
Linking billing needs `roles/billing.user` on `01840C-61ACE5-5FE73D`. Billing
Account Administrator is not required. If Google says `matabar-online-prod` is
taken, change `project_id` in `env.hcl` only.

Manual Terragrunt commands run through Nx: `infra:bootstrap-plan` and
`infra:bootstrap-apply` run the bootstrap units in order, and `infra:tg` passes
its arguments to `terragrunt`; all refuse to run when `CI=true`. Run them with
the dev shell's tools on the `PATH`, with unit paths relative to `infra/`, using
user credentials (not Workload Identity):

```bash
bun --bun nx run infra:bootstrap-plan    # plan project, tfstate, github-wif in that order
bun --bun nx run infra:bootstrap-apply   # apply them in that order; stops at the first failure
```

`infra:bootstrap-plan` and `infra:bootstrap-apply` run the bootstrap units one
after the other in apply order (`.github/scripts/terragrunt-bootstrap.sh`), each
with its own confirmation, and refuse to run in CI like `infra:tg`. When an
agent session runs `infra:bootstrap-apply`, or `infra:tg` with a changing
command, the approval gate stops it and asks the owner first (see
[Approval gate](approval-gate.md)); plans pass without a prompt. Arguments after
`--` go to every unit (for example
`bun --bun nx run infra:bootstrap-plan -- -refresh-only`). One unit on its own:

```bash
bun --bun nx run infra:tg -- --working-dir live/prod/gcp/europe-west4/bootstrap/github-wif apply
```

The bootstrap units keep **local** state in these gitignored files:

- <!-- markdownlint-disable-next-line MD013 --> `infra/live/prod/gcp/europe-west4/projects/matabar-prod/project/terraform.tfstate`
- `infra/live/prod/gcp/europe-west4/bootstrap/tfstate/terraform.tfstate`
- `infra/live/prod/gcp/europe-west4/bootstrap/github-wif/terraform.tfstate`

**The backup is automatic.** Each of these units has a Terragrunt `after_hook`
(`backup_state`) that copies its `terraform.tfstate` to the same path under the
`bootstrap-backup/` prefix of the state bucket,
`gs://matabar-online-prod-tfstate` (for example
`bootstrap-backup/bootstrap/github-wif/terraform.tfstate`) after every `apply`,
`destroy` and `import`, also when the command failed part-way (`run_on_error`).
It runs `gcloud storage cp`, which uses the `gcloud auth login` account, not the
Application Default Credentials OpenTofu uses: both logins are needed. `state`
commands do not trigger it (it would also fire on read-only `state list`); after
a `state rm` or `state mv`, run `apply -refresh-only` on the unit to refresh the
copy. The bucket keeps older versions (see [State Backend](state-backend.md)),
so a bad copy can be rolled back, but only while fewer than 10 newer versions
exist and for 90 days: restore promptly. Two consequences:

- On a rebuild from nothing, the project unit's first apply runs before the
  bucket exists, so its hook fails after a good apply. Once `bootstrap/tfstate`
  is applied, run <!-- markdownlint-disable-next-line MD013 -->
  `bun --bun nx run infra:tg -- --working-dir live/prod/gcp/europe-west4/projects/matabar-prod/project apply -refresh-only`;
  its hook then backs the state up. `infra:bootstrap-apply` stops at that first
  failure, so on a rebuild from nothing apply the units one by one with
  `infra:tg` (project, then `europe-west4/bootstrap/tfstate`, then
  `bootstrap/github-wif`), then the project unit's `apply -refresh-only`; use
  `infra:bootstrap-apply` once the bucket exists.
- Run these units only from the machine that holds their state. An apply from a
  fresh clone without the state file would try to create everything, fail, and
  overwrite the backup with a near-empty state (restore the previous object
  version from the bucket).

If these files predate the `infra/` layout, move them by hand from the old
`live/...` unit directories to the matching `infra/live/...` directories. Git
does not move untracked files.

The CI units' remote state needs no seeding: their first plan creates it (see
[State Backend](state-backend.md)).

The repository variables CI authenticates with (`WIF_PLAN_*`, `WIF_APPLY_*`,
`WIF_DEPLOY_*`) and the GitHub Apps' client IDs (`GH_PLAN_APP_CLIENT_ID`,
`GH_APPLY_APP_CLIENT_ID`, `DEV_SHELL_APP_CLIENT_ID`) are managed by the GitHub
unit (see "GitHub repositories"). The `WIF_*` values are built from `env.hcl`
(`project_number` and the service account addresses) and the fixed pool and
provider ids, never from `github-wif` outputs; the client IDs are written in the
unit. CI cannot authenticate before they exist, so on a rebuild the first apply
of the GitHub unit is a local one; the Deploy keeps them in line after that. In
order:

1. Put the new project's number in `project_number` in `env.hcl` (a new project
   gets a new number).
2. Create the two GitHub Apps (see GitHub Apps in
   [Outside code](outside-code.md)) and put their client IDs in the unit
   (`GH_PLAN_APP_CLIENT_ID`, `GH_APPLY_APP_CLIENT_ID`; a new `matabar-dev-shell`
   App's goes in `DEV_SHELL_APP_CLIENT_ID`). Commit both edits on a branch; CI
   cannot plan them yet.
3. Apply the GitHub unit locally, with the owner's own `gh` login for that shell
   only. If the repository variables do not exist (a rebuild from nothing), skip
   the import blocks, which would fail on a missing variable:

   ```bash
   export GITHUB_TOKEN="$(gh auth token)"   # not a TF_VAR; it is not written to state
   GITHUB_UNIT_SKIP_IMPORTS=true bun --bun nx run infra:tg -- --working-dir live/prod/github/repos apply
   ```

   Without `GITHUB_UNIT_SKIP_IMPORTS` the imports adopt the variables named in
   `imported_variables` (the unit) that still exist and set their values; if
   only some of those exist, delete the rest with `gh variable delete` first. A
   variable outside that list (today `DEV_SHELL_APP_CLIENT_ID`) is never
   imported, so the apply creates it and fails if it still exists: delete it
   with `gh variable delete` first in either case. This apply also creates the
   `production`, `github-plan` and `dev-shell-env` environments.

4. Store the two Apps' keys in the `github-plan` and `production` environments
   (see GitHub Apps in [Outside code](outside-code.md)), then merge the branch
   from steps 1 and 2 through a pull request. Until the keys are stored, the
   drift and Deploy plans fail at the token step, and so does an apply. The
   `matabar-dev-shell` App's key goes in `dev-shell-env` the same way; it is not
   needed to bootstrap.

The GitHub unit imports `matabar/matabar` and its vulnerability alerts, protects
`main`, and creates the `production` environment (no required reviewer, see
[Plan, deploy and drift](plan-deploy-drift.md)), the `github-plan` environment
and the `dev-shell-env` environment.

Then publish the zone:

```bash
bun --bun nx run infra:tg -- --working-dir live/prod/gcp/europe-west4/projects/matabar-prod/dns/matabar-online apply
bun --bun nx run infra:tg -- --working-dir live/prod/gcp/europe-west4/projects/matabar-prod/dns/matabar-online output name_servers
```

In Namecheap, open the domain, set Nameservers to **Custom DNS**, and enter the
name servers from that output. This is manual (the registrar is outside code;
see [Outside code](outside-code.md)). Switching nameservers turns off Namecheap
BasicDNS, including the leftover email forwarding
(`eforward1-5.registrar-servers.com` and
`v=spf1 include:spf.efwd.registrar-servers.com ~all`). Mail for the domain stops
until `enable_email_forwarding` is set and an ImprovMX account exists. ImprovMX
is not created by Terraform.

Confirm the delegation before any DS record:

```bash
dig NS matabar.online @1.1.1.1
dig NS matabar.online @8.8.8.8
dig SOA matabar.online @1.1.1.1
```

The NS answers should be the Google name servers. Then:

```bash
bun --bun nx run infra:tg -- --working-dir live/prod/gcp/europe-west4/projects/matabar-prod/dns/matabar-online output dnssec_ds_records
```

At Namecheap, add one DS record using the `sha256` digest: key tag, algorithm
**13** (`ecdsap256sha256`), digest type **2**, and the digest. Add the DS only
after the Google name servers answer. A DS published while Namecheap is still
authoritative makes validating resolvers treat the domain as bogus.

Check DNSSEC with `dig +dnssec SOA matabar.online @1.1.1.1` and
[dnsviz.net](https://dnsviz.net). Re-run the failed Deploy workflow; its `apply`
job runs after the `plan` job unless the plan destroys or replaces anything.

## What the bootstrap tier grants

The grants the CI identities cannot make themselves, and the runtime account's
roles, are made in `bootstrap/github-wif`, one page per stack:
[GitHub Actions identity](github-actions-identity.md),
[Cloud Run foundation](cloud-run-foundation.md),
[Sign-in foundation](sign-in-foundation.md),
[Firebase service account and Hosting permissions](firebase-service-account.md)
and [Firestore](firestore.md) (the `(default)` database: the runtime grant, the
apply role `firestoreConfigAdmin` and the plan reads, with the owner's steps).

Every binding of a custom role made in `bootstrap/github-wif` takes the role id
from a 60-second `time_sleep` keyed on the role ids, so a rebuild of the unit
(or a recreated role) converges in one apply instead of failing with "Role ...
does not exist" until a re-apply
([#121](https://github.com/matabar/matabar/issues/121),
[#312](https://github.com/matabar/matabar/issues/312)). The state roles have
`state_roles_propagation` ([State backend](state-backend.md)),
`firestoreConfigAdmin` has `firestore_role_propagation`, and the five project
roles (`runDomainMappingsAdmin`, `planRunReader`, `homeAuthUsers`,
`identityPlatformConfigAdmin`, `secretContainersAdmin`) share
`project_roles_propagation`. A new custom role is added to one of them. Adding a
sleep to roles that already exist changes no binding: the planned role id is the
same value, so the plan shows only the sleep to add.

## What cannot be done in this repository

- `gcloud auth login` and Application Default Credentials
- Granting `roles/billing.user` on the billing account
- Choosing an organization or folder parent, if the Google account requires one
- Creating the two GitHub Apps and storing their keys (see GitHub Apps in
  [Outside code](outside-code.md))
- The Namecheap nameserver change and DS record (see
  [Outside code](outside-code.md))
- An ImprovMX account, if email forwarding is wanted
- Deleting the old `matabar/personal-infra` and `matabar/matabar.online`
  repositories (done 2026-11-27)

## Terragrunt dependencies

Adding or changing a unit: the Claude Code skill
[`terragrunt-unit`](../../.agents/skills/terragrunt-unit/SKILL.md) walks the
rules in this file and in `AGENTS.md` (Infrastructure) and ends with the `infra`
checks. It only points here; the rules stay in these two files.

Downstream stacks reference upstream outputs via `dependency` blocks. Each
dependency defines `mock_outputs` — placeholder values Terragrunt substitutes
when upstream state is unavailable. Mocks are used only for `init`, `validate`,
and `plan` (via `mock_outputs_allowed_terraform_commands`); `apply` always
requires real upstream outputs.

This lets you run `terragrunt validate` or `plan` on a stack before its
dependencies are applied (e.g. on a fresh clone). The `validate` check in CI
runs `terragrunt validate` on every stack and relies on mocks when upstream
state is missing.

When adding a new `dependency.*.outputs.*` reference in `inputs`, add the
matching key to that dependency's `mock_outputs`.

Do not read outputs from the local-backend units (`project`, `bootstrap/*`).
Their state lives only on the machine that applied them, so CI and
`init -backend=false` cannot read it. Units take the project id and the state
bucket from `infra/live/prod/env.hcl` and list bootstrap units in a
`dependencies` block for apply order only.
