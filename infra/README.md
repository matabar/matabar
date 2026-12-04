# infra

OpenTofu and Terragrunt configuration for the `matabar.online` stack. Terragrunt runs through Nx (`nx run infra:tg`, from this directory, with `--working-dir live/...`, or `infra:bootstrap-plan|apply` for the three bootstrap units) or, in CI, through `infra:plan` and `infra:apply`; paths below that start with `infra/` are relative to the repository root.

This directory creates the GCP project, the remote state
bucket, Cloud DNS for `matabar.online`, and the GitHub settings of this very
repository (branch rules, the `production` environment). It does
not run a virtual machine. It replaces the former `matabar/personal-infra` and
`matabar/matabar.online` repositories. The static site lives in
[`apps/home`](../apps/home/README.md).

This repository is public. Its history was rewritten on 2026-11-27 to drop
author email addresses and the retired VM stack's SSH allowlist IPs. The
former repositories, including the private archive, have been deleted.

## Directory Structure

- `infra/root.hcl`: Root configuration. Generates the remote state backend (GCS).
- `infra/modules/`: Reusable OpenTofu modules, organized by cloud provider.
  - `infra/modules/gcp/project`: GCP project, API enablement, and Firebase on the project
  - `infra/modules/gcp/storage-bucket`: Versioned GCS bucket (used for Terraform state)
  - `infra/modules/gcp/dns-zone`: Public Cloud DNS zone, DNSSEC, and record sets
  - `infra/modules/gcp/github-wif`: Workload Identity Federation for GitHub Actions
  - `infra/modules/gcp/artifact-registry`: Docker repository with cleanup policies and writer members
  - `infra/modules/gcp/cloud-run-service`: Cloud Run v2 service that scales to zero, optionally public
  - `infra/modules/gcp/cloud-run-domain-mapping`: Cloud Run domain mapping (preview feature)
  - `infra/modules/gcp/project-checks`: read-only `check` blocks for project settings no CI unit manages (today the enabled API set)
  - `infra/modules/gcp/identity-platform`: Identity Platform (Google sign-in only), the OAuth client secret container, and the browser API key
  - `infra/modules/github/repos`: This repository: vulnerability alerts, branch rules, and the `production` and `github-plan` environments
- `.github/workflows/`: `pr-checks` (Nx-driven fmt, validate, tflint, trivy, plus plan), `deploy` (plan and gated apply on `main`), `drift` (daily plan), and `terragrunt-run` (shared plan/apply).
- `infra/live/`: Live infrastructure configurations.
  - `infra/live/prod/env.hcl`: Project id, billing account, and organization parent
  - `infra/live/prod/gcp/provider.hcl`: Generated Google provider block
  - `infra/live/prod/gcp/europe-west3/region.hcl`: Region setting consumed by units
  - `infra/live/prod/gcp/europe-west3/bootstrap/tfstate/`: GCS state bucket (local backend)
  - `infra/live/prod/gcp/europe-west3/projects/matabar-prod/project/`: GCP project (local backend, bootstrap tier)
  - `infra/live/prod/gcp/europe-west3/bootstrap/github-wif/`: GitHub Actions identities (plan, apply, app deploy; local backend)
  - `infra/live/prod/gcp/europe-west3/projects/matabar-prod/dns/matabar-online/`: `matabar.online` zone
  - `infra/live/prod/gcp/europe-west3/projects/matabar-prod/project-checks/`: drift check of the enabled APIs (no resources)
  - `infra/live/prod/gcp/europe-west3/projects/matabar-prod/identity-platform/`: sign-in for `matabar.online` (Identity Platform is global; the unit sits with the other project-wide units)
  - `infra/live/prod/gcp/europe-west4/region.hcl`: region of the Cloud Run units (Cloud Run domain mappings are not offered in `europe-west3`)
  - `infra/live/prod/gcp/europe-west4/projects/matabar-prod/artifact-registry/`: Docker repository `home`
  - `infra/live/prod/gcp/europe-west4/projects/matabar-prod/cloud-run/home/`: Cloud Run service `home`
  - `infra/live/prod/gcp/europe-west4/projects/matabar-prod/cloud-run/apex-domain/` and `www-domain/`: domain mappings for `matabar.online` and `www.matabar.online`
  - `infra/live/prod/github/repos/`: this repository's settings, branch rules, production environment

## State Backend

All units store state in the GCS bucket named by `state_bucket` in `infra/live/prod/env.hcl`
(`matabar-prod-tfstate`). `infra/root.hcl` reads that value. The bucket blocks public
access, uses uniform bucket-level access, and keeps object versions. Two
lifecycle rules prune them: a noncurrent version is deleted once 10 newer
versions exist, and every noncurrent version is deleted 90 days after it
became noncurrent (the only rule that removes the history of a deleted object,
such as the state of a removed unit). The bucket's 7-day soft delete still
lets a version deleted by these rules be restored for a week.
Two bootstrap-tier units keep their state **local** to avoid a chicken-and-egg
dependency on the bucket:

- `projects/matabar-prod/project` (the project must exist before the bucket)
- `bootstrap/tfstate` (creates the bucket itself)

**A new CI unit needs no hand step for its state.** On the first `init` of a
unit with no state, the gcs backend writes an empty `default.tfstate`: it
creates `<prefix>/default.tflock`, creates `<prefix>/default.tfstate` and
deletes the lock, even with `-lock=false`. The first plan of a new unit runs
as `github-tf-plan`, so `bootstrap/github-wif` gives that identity exactly
this, on the state bucket and nothing else
([#100](https://github.com/matabar/matabar/issues/100), gap 14, owner
decision 2026-12-03):

- custom role `stateSeedCreator` (`storage.objects.create`), with the IAM
  condition `live/**/default.tfstate` or `live/**/default.tflock`;
- custom role `stateLockRemover` (`storage.objects.delete`), with the IAM
  condition `live/**/default.tflock`.

It cannot overwrite or delete an existing state: GCS needs
`storage.objects.delete` on an object to overwrite it, and the plan identity
has that only for lock objects. `bootstrap-backup/` is outside `live/`. The
remaining risk, accepted by the owner, is that code in a plan job could delete
or create a lock object, and so break the lock of a running apply or block
applies until `force-unlock`; plan jobs run only for the owner's branches and
Dependabot, and applies are serialized by the Deploy workflow's concurrency
group. IAM conditions on a bucket need uniform bucket-level access, which the
bucket has. A new custom role takes a moment before a binding accepts it (the
first apply failed with "Role ... does not exist in the resource's hierarchy"),
so the module waits 60 seconds (`time_sleep`, `hashicorp/time`) between
creating the two roles and binding them; a rebuild converges in one apply.

## Project identity

`infra/live/prod/env.hcl` is the only place that sets the project id and the billing
account. The project module takes `billing_account` as a required input and
does not embed an account id.

The project id is `matabar-online-prod`. If Google says that id is already
taken, change `project_id` in `env.hcl` and apply again. `org_id` and
`folder_id` stay null so the project is created with no organization parent.
Set exactly one of them when the Google account belongs to Cloud Identity or
Workspace.

The project unit enables every API in `project_bootstrap_services` and
`project_services` in `infra/live/prod/env.hcl`; together they equal the live
set (23 APIs). Add or remove an API there only.
`servicemanagement`, `storage-api` and `storage-component` were turned on by
Google and Firebase as dependencies and are adopted with `import` blocks that
the unit generates into `imports.tf`. `google_project_service` is not
authoritative: an API enabled outside code does not show in a plan, and CI
never plans this bootstrap unit. The CI unit `project-checks` covers that (see
"Plan, deploy and drift").

Firebase is on the project: Identity Platform's `initializeAuth` added it
([#67](https://github.com/matabar/matabar/issues/67)). The unit adopts it as
`google_firebase_project` (only in the `google-beta` provider, pinned like
`google`; `firebase_enabled = true`) with an `import` block and
`prevent_destroy`, since the API cannot remove Firebase from a project. The
apply identity has no `firebase.projects.update`, which is one reason this
lives in the bootstrap tier. Expected owner plan for that change
([#100](https://github.com/matabar/matabar/issues/100)): 4 to import, 0 to
add, change or destroy.

The project has no default service accounts. The default Compute Engine
account held `roles/editor` and was deleted with `gcloud` during the cleanup
of [#95](https://github.com/matabar/matabar/issues/95). The unit states that in
code with `google_project_default_service_accounts` (`action = "DELETE"`,
`restore_policy = "NONE"`, `delete_default_service_accounts = true`). The
resource acts only when it is created: it deletes any default account it finds
(none today, so the first apply changes nothing live). If the Compute API is
ever enabled again, a default account may come back; `project-checks` reports
the API, and replacing this resource (`-replace`) deletes such an account. Expected owner plan
for that change: 1 to add, 0 to change or destroy.

Linking billing requires `roles/billing.user` on billing account
`01840C-61ACE5-5FE73D`. Creating the project with no organization uses the
identity that owns the Application Default Credentials. Inside an organization,
that identity also needs `roles/resourcemanager.projectCreator`.

## Bootstrap and cutover

Nothing in this repository has been applied. Merge this stack before the first
apply. Branch protection is not active until the GitHub unit is applied, so
the merge is not blocked by the new required checks. The deploy workflow on
`main` fails until the steps below are done; re-run it at the end.

Get OpenTofu, Terragrunt, TFLint and Trivy from the dev shell (`nix develop` at the repository root, or direnv with nix-direnv; `flake.nix` defines them and `flake.lock` pins the versions; any other install that puts them on the `PATH` works too). Install the pre-commit hook (see the root README, "Git hook"). Then:

```bash
gcloud auth login
gcloud auth application-default login
```

Do not set an Application Default Credentials quota project until some project
exists. If project creation fails because an API has no quota project, and you
already have a different GCP project, run
`gcloud auth application-default set-quota-project EXISTING_PROJECT_ID` and
apply again.

`org_id` and `folder_id` in `infra/live/prod/env.hcl` are null, so the project is
created with no organization parent. That matches a personal Google account.
If the account is inside Cloud Identity or Workspace and the organization
forbids parentless projects, set exactly one of `org_id` or `folder_id`.
Inside an organization the identity also needs
`roles/resourcemanager.projectCreator`. Linking billing needs
`roles/billing.user` on `01840C-61ACE5-5FE73D`. Billing Account Administrator
is not required. If Google says `matabar-online-prod` is taken, change
`project_id` in `env.hcl` only.

Manual Terragrunt commands run through Nx: `infra:bootstrap-plan` and `infra:bootstrap-apply` run the three bootstrap units in order, and `infra:tg` passes its arguments to `terragrunt`; all refuse to run when `CI=true`. Run them with the dev shell's tools on the `PATH`, with unit paths relative to `infra/`, using user credentials (not Workload Identity):

```bash
bun --bun nx run infra:bootstrap-plan    # plan project, tfstate, github-wif in that order
bun --bun nx run infra:bootstrap-apply   # apply them in that order; stops at the first failure
```

`infra:bootstrap-plan` and `infra:bootstrap-apply` run the three bootstrap
units one after the other in apply order (`.github/scripts/terragrunt-bootstrap.sh`),
each with its own confirmation, and refuse to run in CI like `infra:tg`.
When an agent session runs `infra:bootstrap-apply`, or `infra:tg` with a
changing command, the approval gate stops it and asks the owner first (see
"Approval gate" below); plans pass without a prompt.
Arguments after `--` go to every unit (for example
`bun --bun nx run infra:bootstrap-plan -- -refresh-only`). One unit on its own:

```bash
bun --bun nx run infra:tg -- --working-dir live/prod/gcp/europe-west3/bootstrap/github-wif apply
```

The first three units keep **local** state in these gitignored files:

- `infra/live/prod/gcp/europe-west3/projects/matabar-prod/project/terraform.tfstate`
- `infra/live/prod/gcp/europe-west3/bootstrap/tfstate/terraform.tfstate`
- `infra/live/prod/gcp/europe-west3/bootstrap/github-wif/terraform.tfstate`

**The backup is automatic.** Each of the three units has a Terragrunt
`after_hook` (`backup_state`) that copies its `terraform.tfstate` to the same
path under the `bootstrap-backup/` prefix of `gs://matabar-prod-tfstate`
(for example `bootstrap-backup/bootstrap/github-wif/terraform.tfstate`) after
every `apply`, `destroy` and `import`, also when the command failed part-way
(`run_on_error`). It runs `gcloud storage cp`, which uses the `gcloud auth
login` account, not the Application Default Credentials OpenTofu uses: both
logins are needed. `state` commands do not trigger it (it would also fire on
read-only `state list`); after a `state rm` or `state mv`, run
`apply -refresh-only` on the unit to refresh the copy. The bucket keeps older
versions (see "State Backend"), so a bad copy can be rolled back, but only
while fewer than 10 newer versions exist and for 90 days: restore promptly.
Two consequences:

- On a rebuild from nothing, the project unit's first apply runs before the
  bucket exists, so its hook fails after a good apply. Once `bootstrap/tfstate`
  is applied, run `bun --bun nx run infra:tg -- --working-dir
  live/prod/gcp/europe-west3/projects/matabar-prod/project apply -refresh-only`;
  its hook then backs the state up. `infra:bootstrap-apply` stops at that
  first failure, so on a rebuild from nothing apply the units one by one with
  `infra:tg` (project, then `bootstrap/tfstate`, then `bootstrap/github-wif`),
  then the project unit's `apply -refresh-only`; use `infra:bootstrap-apply`
  once the bucket exists.
- Run these units only from the machine that holds their state. An apply from
  a fresh clone without the state file would try to create everything, fail,
  and overwrite the backup with a near-empty state (restore the previous
  object version from the bucket).

If these files predate the `infra/` layout, move them by hand from the old `live/...` unit directories to the matching `infra/live/...` directories. Git does not move untracked files.

The CI units' remote state needs no seeding: their first plan creates it (see
"State Backend").

The repository variables CI authenticates with (`WIF_PLAN_*`, `WIF_APPLY_*`,
`WIF_DEPLOY_*`) and the GitHub Apps' client IDs (`GH_PLAN_APP_CLIENT_ID`,
`GH_APPLY_APP_CLIENT_ID`) are managed by the GitHub unit (see "GitHub
repositories"). The `WIF_*` values are built from `env.hcl`
(`project_number` and the service account addresses) and the fixed pool and
provider ids, never from `github-wif` outputs; the client IDs are written in
the unit. CI cannot authenticate before they exist, so on a rebuild the first
apply of the GitHub unit is a local one; the Deploy keeps them in line after
that. In order:

1. Put the new project's number in `project_number` in `env.hcl` (a new
   project gets a new number).
2. Create the two GitHub Apps (see "GitHub Apps" under "Outside code") and put
   their client IDs in the unit (`GH_PLAN_APP_CLIENT_ID`,
   `GH_APPLY_APP_CLIENT_ID`). Commit both edits on a branch; CI cannot plan
   them yet.
3. Apply the GitHub unit locally, with the owner's own `gh` login for that
   shell only. If the repository variables do not exist (a rebuild from
   nothing), skip the import blocks, which would fail on a missing variable:

   ```bash
   export GITHUB_TOKEN="$(gh auth token)"   # not a TF_VAR; it is not written to state
   GITHUB_UNIT_SKIP_IMPORTS=true bun --bun nx run infra:tg -- --working-dir live/prod/github/repos apply
   ```

   Without `GITHUB_UNIT_SKIP_IMPORTS` the imports adopt variables that still
   exist and set their values; if only some exist, delete the rest with `gh variable delete` first. This apply also creates the `production` and
   `github-plan` environments.
4. Store the two Apps' keys in the `github-plan` and `production`
   environments (see "GitHub Apps"), then merge the branch from steps 1 and 2
   through a pull request. Until the keys are stored, the drift and Deploy
   plans fail at the token step, and so does an apply.

The GitHub unit imports `matabar/matabar` and its vulnerability alerts,
protects `main`, and creates the `production` environment (with `matabar` as
the required reviewer) and the `github-plan` environment.

Then publish the zone:

```bash
bun --bun nx run infra:tg -- --working-dir live/prod/gcp/europe-west3/projects/matabar-prod/dns/matabar-online apply
bun --bun nx run infra:tg -- --working-dir live/prod/gcp/europe-west3/projects/matabar-prod/dns/matabar-online output name_servers
```

In Namecheap, open the domain, set Nameservers to **Custom DNS**, and enter
the name servers from that output. This is manual (the registrar is outside
code; see "Outside code"). Switching nameservers turns
off Namecheap BasicDNS, including the leftover email forwarding
(`eforward1-5.registrar-servers.com` and
`v=spf1 include:spf.efwd.registrar-servers.com ~all`). Mail for the domain
stops until `enable_email_forwarding` is set and an ImprovMX account exists.
ImprovMX is not created by Terraform.

Confirm the delegation before any DS record:

```bash
dig NS matabar.online @1.1.1.1
dig NS matabar.online @8.8.8.8
dig SOA matabar.online @1.1.1.1
```

The NS answers should be the Google name servers. Then:

```bash
bun --bun nx run infra:tg -- --working-dir live/prod/gcp/europe-west3/projects/matabar-prod/dns/matabar-online output dnssec_ds_records
```

At Namecheap, add one DS record using the `sha256` digest: key tag, algorithm
**13** (`ecdsap256sha256`), digest type **2**, and the digest. Add the DS only
after the Google name servers answer. A DS published while Namecheap is still
authoritative makes validating resolvers treat the domain as bogus.

Check DNSSEC with `dig +dnssec SOA matabar.online @1.1.1.1` and
[dnsviz.net](https://dnsviz.net). Re-run the failed Deploy workflow and approve
its `apply` job in the `production` environment after reading the `plan` job.

### What cannot be done in this repository

- `gcloud auth login` and Application Default Credentials
- Granting `roles/billing.user` on the billing account
- Choosing an organization or folder parent, if the Google account requires one
- Creating the two GitHub Apps and storing their keys (see "GitHub Apps" under "Outside code")
- The Namecheap nameserver change and DS record (see "Outside code")
- Approving the `production` deployment
- An ImprovMX account, if email forwarding is wanted
- Deleting the old `matabar/personal-infra` and `matabar/matabar.online` repositories (done 2026-11-27)

### Terragrunt dependencies

Adding or changing a unit: the Claude Code skill [`terragrunt-unit`](../.claude/skills/terragrunt-unit/SKILL.md) walks the rules in this file and in `AGENTS.md` (Infrastructure Conventions) and ends with the `infra` checks. It only points here; the rules stay in these two files.

Downstream stacks reference upstream outputs via `dependency` blocks. Each dependency defines `mock_outputs` — placeholder values Terragrunt substitutes when upstream state is unavailable. Mocks are used only for `init`, `validate`, and `plan` (via `mock_outputs_allowed_terraform_commands`); `apply` always requires real upstream outputs.

This lets you run `terragrunt validate` or `plan` on a stack before its dependencies are applied (e.g. on a fresh clone). The `validate` check in CI runs `terragrunt validate` on every stack and relies on mocks when upstream state is missing.

When adding a new `dependency.*.outputs.*` reference in `inputs`, add the matching key to that dependency's `mock_outputs`.

Do not read outputs from the local-backend units (`project`, `bootstrap/*`). Their state lives only on the machine that applied them, so CI and `init -backend=false` cannot read it. Units take the project id and the state bucket from `infra/live/prod/env.hcl` and list bootstrap units in a `dependencies` block for apply order only.

## Approval gate

Locally, nothing stops a Claude Code session from running a changing command
except the permission prompt, and a permission rule or a permissive mode can
skip that. The `approval-gate.ts` hook (`.claude/hooks/`, registered for the
`Bash` tool in `.claude/settings.json`) puts the commands below behind the
owner's explicit approval. In CI the gate stays the `production` environment
approval (see "Plan, deploy and drift").

**Approval route.** The hook pauses the command and Claude Code shows its
permission prompt (marked `[settings]`) with the reason. The owner reads the
command and approves it once, or says no. Approve only a command you mean to
run now; do not add an allow rule for a gated command. Where no prompt can be
shown, the hook refuses the command with the same reason: run it yourself in a
terminal (for example `bun --bun nx run infra:bootstrap-apply` from `infra/`),
or switch the session to a mode that prompts and let the agent retry.

### Gated commands

The hook looks at every command in the line (after `;`, `&&`, `||`, `|`,
newlines, inside `( )`, `$( )`, backticks and `sh -c`/`eval`/`env -S`
strings), through wrappers (`env`, `sudo`, `timeout`, `nohup`, `nice`,
`xargs`, `watch`, `find -exec`, `bun --bun`, `bun x`, `bunx`,
`npx`, `ssh`, a full path to the binary) and through quoting and escapes.

`nix`, `nix-shell` and `direnv` have too many command-line forms to parse, so
the hook over-approximates: it classifies no word as subcommand, flag value or
installable, and checks every candidate command the line could run. The line is
gated when any candidate is gated: every suffix of the words that starts at a
known program or shell, or at a computed word such as `"$TG"` or `$(...)`, which
gets the computed-program check (judged as if run alone, so `nix develop -c gh
pr merge 150 --admin` and `direnv exec . terragrunt apply` are caught); every
word with whitespace, as a command string (`--run 'tofu apply'`); every
installable-like word (`...#attr`, `github:owner/repo`, or a bare attribute such
as the `opentofu` in `nix-shell -p opentofu`) whose attribute maps to a program
(`opentofu` is `tofu`, `google-cloud-sdk` is `gcloud`, a known program or shell
name stands for itself), run with all later words and every `--` removed (`nix
run nixpkgs#opentofu destroy -- -auto-approve` is `tofu destroy -auto-approve`);
and heredoc bodies. It also asks when a word that is none of these mentions a
gated tool (`--run 'tofu${IFS}destroy'`), and, when no candidate is found or the
line is fed by a pipe or process substitution, when any word, attribute, body or
the piped-in line does (including `opentofu` and `google-cloud-sdk`). As a
backstop for forms the candidates miss (Nix flags between the installable and
`--`, Nix expressions such as `--expr 'with import <nixpkgs> {}; opentofu'`,
package aliases such as `gitMinimal`), it also asks when the line names a gated
tool or its package (`git` and its camel-case package variants such as
`gitMinimal`, `gh`, the Terraform family, `gcloud`, `gsutil`, `bq`) together
with a changing verb (`apply`, `destroy`, `import`, `init`, `push`, `merge`,
`deploy`, `delete`, `create`, `api`, `workflow`, `rerun` and the like; leading
dashes are ignored, so `-migrate-state` counts) anywhere in it, so `nix develop
-c git push origin feature/x` asks too. A rare harmless form may therefore ask;
the read-only forms (`nix develop --command terragrunt plan`, `nix flake
update`, `nix run nixpkgs#hello`) pass.

| Tool | Gated |
| --- | --- |
| `terragrunt`, `tofu`, `terraform` | `apply`, `destroy`, `import`, `taint`, `untaint`, `force-unlock`, `refresh`, `test`; `state` with any subcommand but `list`, `show`, `pull`; `init -migrate-state` or `-force-copy`; `backend delete/migrate/bootstrap`; `workspace new/delete`; whatever `terragrunt exec --` runs, by these rules. Also through `run --all --`, `run-all` and `stack run`. |
| Nx | the `apply` and `bootstrap-apply` targets in any form (`nx run infra:apply`, `nx apply infra`, `run-many`/`affected -t apply`); `infra:tg` when its arguments are a gated Terragrunt command (after `--` or in `--args=`); what `nx exec --` runs. Calling `.github/scripts/terragrunt-bootstrap.sh apply`, `terragrunt-local.sh` or `terragrunt-ci.sh` (unless `MODE=plan`) directly is gated the same way. |
| `gcloud` | any command with a changing verb: `create`, `delete`, `update`, `deploy`, `set`, `unset`, `enable`, `disable`, `import`, `export`, `add`, `remove`, `start`, `stop`, `execute`, `submit`, `login`, `revoke`, `activate`, `cp`, `mv`, `rm`, `rsync` and the rest of the list in the hook, and any `add-*`, `remove-*`, `set-*`, `update-*`, `create-*`, `delete-*` verb (such as `add-iam-policy-binding`). A `gcloud` command with no verb the hook knows as read-only also asks. |
| `gsutil`, `bq` | anything but `ls`, `cat`, `du`, `stat`, `hash` (`gsutil`), `ls`, `show`, `head` (`bq`), `help` and `version`; a `get` subcommand passes. |
| `gh` | `gh api` with a method other than `GET`/`HEAD`, or with `-f`/`-F`/`--field`/`--raw-field`/`--input` and no method (`gh` then sends `POST`), including approving a pending deployment; `gh api graphql` with a `mutation`; `gh workflow run/enable/disable`; `gh secret set/delete`; `gh variable set/delete`; `gh repo delete/archive/unarchive/edit/rename`; `gh repo deploy-key add/delete`; `gh release create/delete/edit/upload/delete-asset`; `gh run rerun` (it can redeploy the site); `gh pr merge --admin` (it overrides the `protect-main` ruleset); a `gh alias set` whose expansion is gated, or read from stdin (`-`), and `gh alias import`. |
| `git` | `push` with `--force`, `--force-with-lease`, `-f` (also inside `-fu`), `--mirror`, `--delete`, `-d`, `--prune`, a `+refspec` or a `:branch` deletion, unless `--dry-run`; a `git -c alias.x='!...'` whose command is gated; a `git -c` that sets `remote.<name>.mirror` or `remote.<name>.push`; a computed `git push` argument that starts with `-` (`-f$(...)`). A computed branch (`git push -u origin "$(git branch --show-current)"`) passes. |
| Anything else | a shell or `source` fed from a pipe or `/dev/stdin`, or from a process substitution when the line mentions a gated tool (the hook cannot see the commands; a heredoc or here-string is read and judged); `bash`, `sh` or `source` running one of the three repository scripts above; `xargs` (which appends words from its input) running a shell or a wrapper (`env`, `eval`, `sudo`, `nice`, `time`, `watch`, `ssh`, `direnv`, `parallel`, ...), or a gated tool, also through `bun x`/`bunx`/`npx`/`pnpm exec`, unless the line writes a read-only form in full: a Terraform-family read verb (not `init`), `nx show`, `nx format:check` or `nx run <project>:<read target>` (no `-t`/`-p` lists), a `gcloud`/`gsutil`/`bq` read verb, a `git` subcommand other than `push`, or a `gh` command other than `api` and `pr merge`; so `xargs -I{} terragrunt --working-dir {} validate`, `xargs gh pr view` and `xargs bunx eslint` pass; `xargs` running a program the hook does not know (a tool manager's `exec`, a task runner) when the line mentions a gated tool; GNU `sed` whose script can run a command (the `e` command, as in `sed -n '1e terragrunt apply'`, a bare `e` that runs its input, the `e` flag of `s///e`, a script read with `-f`, or a script holding a variable or substitution, such as `"${n},+20p"`) when the line mentions a gated tool; the script is the `-e`/`--expression` value (long-option prefixes such as `--e` and clusters such as `-ne` included; an `-i` suffix is not read) or else the first operand after any `--`, computed file operands do not count, the script is read command by command so an `e` inside a regex or an `s`/`y` argument does not count, and a `sed` found among an unknown wrapper's arguments (`find -exec sed ...`) is judged the same way; an `alias` whose value mentions a gated tool; the body of a function defined in the line; inline code (`python -c`, `node -e`, `bun -e`, `perl`, `awk`, `make`, ...) that mentions a gated tool; a computed program name (`$TG apply`, `terra*grunt`) with a gated tool or a changing verb in the line; a line that cannot be parsed (an unclosed quote, a `case` inside `$( )`) and mentions a gated tool. |

Never gated: `plan`, `validate`, `fmt`, `output`, `show`, `state list|show|pull`,
`infra:plan`, `infra:bootstrap-plan`, the check targets, `bun run check`, `bun run check:all`, `bun --bun nx affected -t fmt validate tflint trivy lint typecheck test build image`, `bun --bun nx run-many -t fmt validate tflint trivy lint typecheck test build image`,
`gcloud` `describe`, `list`, `get-*`, `read`, `logs`, `print-*`, `gh` `view`,
`list`, `diff`, `checks`, `gh api` `GET` requests, `gh run view|list`, `git push` to a computed branch, `gh pr create|merge` without `--admin`
(sessions merge after review by design), ordinary `git push`, and text that only
mentions a gated command (`grep 'terragrunt apply'`, a commit message, a pull
request body, a heredoc fed to `cat`).

### Behaviour per permission mode

| Mode | What happens to a gated command |
| --- | --- |
| `default`, `acceptEdits`, `plan` | The hook answers `ask`: the permission prompt shows the reason and the owner decides. |
| `auto` | The hook answers `ask`. The docs say a hook's `ask` goes to the prompt and the auto-mode classifier does not decide it. |
| `bypassPermissions`, `dontAsk` | The hook answers `deny` with the reason. `dontAsk` turns every prompt into a refusal, and the docs do not promise a prompt for a hook's `ask` under `bypassPermissions`, so the hook refuses instead of relying on one. |
| `claude -p` (non-interactive) | An `ask` nobody can answer is refused; Claude reads the reason. |

Subagents run the same hooks. Deny and ask permission rules still apply on
top of the hook. The docs do not say whether a matching allow rule (in any
settings file) overrides a hook's `ask`, so the repository adds none for
gated commands and the owner should not either.

**Fails safe.** The settings entry has `"onFailure": "block"` (Claude Code
2.1.295 or later): if the hook crashes, times out (10 seconds) or cannot start
(no Bun and no Nix, or Nix with flakes turned off), the `Bash` call is
blocked. The hook starts through `.github/scripts/dev-shell.sh`: inside the
dev shell it runs Bun directly; outside it, it enters `nix develop` first,
which adds about 0.2 s (about 1 s on the first call after tracked files
change). After a fresh clone or a `flake.lock` bump, building the shell can
outlast the timeout and block that call, so run `nix develop` once first.
Unreadable input blocks; an error in the hook's own analysis blocks a command
that mentions a gated tool and lets others through. The hook acts only in a
session whose project or working directory is a checkout of this repository;
the hook script itself uses no network and answers in about 10 ms (the
launcher's `nix develop` may download the shell on a cold call, as above).

### Known bypasses

The gate is a guardrail against an agent running a changing command by
mistake, not a sandbox. It does not see:

- scripts, Makefiles, package scripts, aliases and shell functions defined
  outside the command, and programs the agent wrote and runs
  (`bash deploy.sh`, `bun run x.ts`): it reads only the command line;
- a variable set in an earlier `Bash` call or in the shell profile when the
  line has no gated tool name or changing verb (`"$X" "$Y"`);
- encoded or generated commands that do not go through a pipe into a shell
  (for example written to a file first and then run);
- commands run outside the `Bash` tool: the owner's own terminal, the desktop
  app's terminal panel, MCP tools, a cloud session;
- input fed to a shell through another file descriptor (`exec 3< <(...)`
  then `bash <&3`);
- a wrapper the hook does not know (a tool manager's `exec`, a task runner):
  it is not parsed; its arguments are scanned for a known program, which is
  judged as if run alone (so `unknownwrapper exec -- terragrunt apply` asks and
  `... terragrunt plan` passes), and only when xargs feeds the wrapper does any
  gated tool named in the line ask (`echo 'terragrunt apply' | xargs
  unknownwrapper exec --`); a wrapper that hides the tool's name (a task
  defined in a file) passes;
- a `sed` script that runs a command without the line naming a gated tool:
  a script file (`-f`) or a script in a variable set elsewhere, or a bare `e`
  reading its commands from a file named in the line;
- a `gcloud`, `gsutil` or `bq` verb missing from its lists, when the command
  also holds a read-only verb (such as a resource named `list`);
- changes made through an API with another client (`curl` with a token).

The backstops stay the owner's own credentials and IAM, the `production`
environment approval for CI applies, branch protection on `main`, and review.

### Testing the hook

There is no Nx target for hook scripts. The cases live in
`.claude/hooks/approval-gate.test.ts` (each command is piped into the hook as
Claude Code's input; none is run). Run them from the repository root (Bun
skips dot-directories unless given the path):

```bash
bun test ./.claude/hooks/approval-gate.test.ts
```

One command by hand (no output means "no decision"):

```bash
echo '{"cwd":"'"$PWD"'","tool_name":"Bash","permission_mode":"default","tool_input":{"command":"bun --bun nx run infra:bootstrap-apply"}}' | bun .claude/hooks/approval-gate.ts
```

A change to the hook or to the gated set adds its cases to that file (at
least 15 gated and 15 allowed stay in it), runs it, and puts the summary in
the pull request.

## GitHub repositories

`infra/live/prod/github/repos` uses the `integrations/github` provider. The token is
the `GITHUB_TOKEN` environment variable. In CI it is an installation token of
one of two GitHub Apps, minted for this repository only: the plan App
for the drift and Deploy plans (pull request and branch plans get no GitHub
token and leave this unit out), the apply App for the approved
apply (see "GitHub Apps" under "Outside code"). An App token cannot create a
repository under a personal account; none is needed, since the unit imports the
one that holds this code. The token is not a Terraform variable and is not
written to state.

The unit imports `matabar/matabar` (public, so rulesets and environment
reviewers work on GitHub Free).

Dependabot vulnerability alerts for `matabar` are a
`github_repository_vulnerability_alerts` resource with `enabled = true`. An
import block adopts the alerts already present on the repository. The
deprecated `vulnerability_alerts` argument is not set on `github_repository`.

Security and Actions settings, adopted with their live values and `import`
blocks ([#100](https://github.com/matabar/matabar/issues/100)):

- `security_and_analysis` on `github_repository`: secret scanning and push
  protection on (GitHub's defaults for a public repository). Advanced
  Security cannot be set on a public repository.
- `github_repository_dependabot_security_updates`: off
  (`dependabot_security_updates`); vulnerability alerts stay on.
- `github_actions_repository_permissions`: Actions on, all actions allowed,
  SHA pinning not enforced by GitHub (AGENTS.md requires full-SHA pins in
  review). Switching to "selected" actions without listing every action in
  use would break every workflow.
- `github_workflow_repository_permissions`: the workflow `GITHUB_TOKEN` is
  read-only by default and cannot approve pull requests.
- `squash_merge_commit_message` is `COMMIT_MESSAGES` (the default, now in
  code).
- Labels `ci`, `dependencies`, `home` and `infra` (`issue_labels`,
  `github_issue_label`). Dependabot only applies labels that exist, and
  `.github/dependabot.yml` uses all four. GitHub's default labels
  (`accessibility`, `bug` and the rest) are left unmanaged.

Not managed by provider 6.13.0, so recorded here instead: secret scanning
non-provider patterns (off; the argument exists but the provider neither
sends nor reads it), validity checks (off) and private vulnerability
reporting (off). Change them only
together with a provider version that manages them.

`main` requires a pull request, linear history (squash merges only, so the pull request title is the commit subject), and
rejects force pushes. It also requires the single status check `ci`, the aggregate job of the PR
checks workflow. It always runs and fails if any project job failed or was
cancelled, so adding a project never changes the ruleset. The production
environment requires the GitHub user `matabar` to approve a deployment.
`prevent_self_review` is false so the only maintainer can approve an apply
they started. Deployments are limited to the protected default branch.

The `github-plan` environment holds the plan App's key (see "GitHub Apps"
under "Outside code"). It has no reviewers, and only protected branches (that
is `main`) may use it, so the drift and Deploy plans can read the key and a
pull request branch cannot.

Migration from the two-repository layout: the former `personal-infra` and
`matabar.online` resources (repositories, alerts, rulesets, environment)
were forgotten from state with `removed` blocks (`destroy = false`), then the
old repositories were deleted by hand (2026-11-27). The blocks are gone now.
Do not recreate those repositories or reuse their resource addresses.

App permissions (repository permissions; Metadata read comes with every
App). Each line is what the unit manages and the endpoints it calls:

| Permission | Plan App | Apply App | Used for |
| --- | --- | --- | --- |
| Administration | write | write | repository settings (including `security_and_analysis`), vulnerability alerts, Dependabot security updates, the ruleset, Actions and workflow permissions, creating or updating the environment |
| Actions | read | read | reading the environment and its branch policy |
| Variables | read | write | the Actions variables ([#107](https://github.com/matabar/matabar/pull/107)) |
| Issues | read | write | the labels ([#108](https://github.com/matabar/matabar/pull/108)) |

Nothing else: no Contents, Environments, Secrets or Workflows permission, and
no webhook. The plan App needs Administration **write** although it never
writes: GitHub returns a repository's merge settings (and
`security_and_analysis`) only to a token with admin or push access, and with
Administration read every plan proposed to set `allow_squash_merge`,
`delete_branch_on_merge` and the merge commit messages again (owner decision,
2026-12-03). That is why its key lives in the `github-plan` environment and
pull request plans get no GitHub token.

**Actions variables.** The six `WIF_*` repository variables and the GitHub
Apps' client IDs (`GH_PLAN_APP_CLIENT_ID`, `GH_APPLY_APP_CLIENT_ID`; public,
written in the unit) are `github_actions_variable` resources
(`actions_variables` in the unit). They
were first set with `gh variable set` and were adopted with `import` blocks
that the unit generates into `imports.tf`
([#100](https://github.com/matabar/matabar/issues/100)). The values are built
from `infra/live/prod/env.hcl`: `project_number`, the pool `github-actions`,
the providers `github-plan`, `github-apply` and `github-deploy`, and the
service account addresses. The module checks their shape (a full provider
name, a service account email). They are CI's own credentials: a wrong value
makes every plan and apply fail to authenticate, and CI cannot then repair
it. Fix such a value with a local apply of this unit (see "Bootstrap and cutover").

## DNS

`dns/matabar-online` publishes a public zone for `matabar.online` with DNSSEC
(ECDSA P-256, NSEC3). The record map points the apex at the four Cloud Run
A and AAAA addresses (the `resource_records` of the `cloud-run/apex-domain` mapping)
and `www` at `ghs.googlehosted.com.` (`cloud-run/www-domain`). Since the
cutover of [#66](https://github.com/matabar/matabar/issues/66) both names are served by Cloud Run.

The apex TXT record set (`apex_txt`, TTL 300) holds the
`google-site-verification=` token that makes the apply service account a
verified owner of `matabar.online` (see "Cloud Run foundation"). It was
created by hand on 2026-12-02 and adopted by an `import` block that the unit
generates into `imports.tf`, so the generic `dns-zone` module has no
`matabar.online`-specific code. The token belongs to the apply identity: do
not replace it with the `google_site_verification_token` data source, which
returns a token for whoever runs the plan (the plan identity would get a
different value, and every plan would show a change). Cloud DNS allows one
record set per name and type, so every apex TXT value goes into this set.

`enable_email_forwarding` is `false`. Set it to `true` to publish ImprovMX MX
records (`10 mx1.improvmx.com.`, `20 mx2.improvmx.com.`) and SPF
`v=spf1 include:spf.improvmx.com ~all`; the SPF string is added to the
`apex_txt` record set next to the verification token. That flag does not create an ImprovMX
account; aliases are configured there. Namecheap email forwarding stops working
once the domain's name servers leave Namecheap. Leave the flag off until a
forwarder is chosen.

The project unit enables `dns.googleapis.com`. The plan service account gets
`roles/dns.reader` and the apply service account gets `roles/dns.admin`.

## GitHub Actions identity

`bootstrap/github-wif` is a bootstrap-tier unit with **local** state. Apply it
with your user credentials after the project and the state bucket. It creates
a Workload Identity pool and three CI service accounts (plus the app's runtime account):

- `github-tf-plan` can read the project and the state bucket. Pull-request
  plans use it and do not lock state. It may also create the empty state of a
  new CI unit (see "State Backend").
- `github-tf-apply` can write state and lock it. Only a token minted for
  `refs/heads/main` in the `production` GitHub environment can impersonate it.
- `github-deploy-home` pushes the app image and deploys Cloud Run
  revisions. Only a token from the deploy workflow on `refs/heads/main` can
  impersonate it (see "Cloud Run foundation").

Each identity has its own pool provider (`github-plan`, `github-apply`,
`github-deploy`). The service accounts are bound to a mapped attribute, never
to `google.subject`: plan to `attribute.repository`, apply to
`attribute.environment` (mapped only by `github-apply`), deploy to
`attribute.job_workflow_ref` (mapped only by `github-deploy`). Google limits a mapped `google.subject`
to 127 bytes. This repository uses GitHub's immutable OIDC subject
(`repo:matabar@<owner id>/matabar@<repo id>:...`), so on a branch push the
`sub` claim is 45 bytes plus the ref, and a branch name over 71 characters
(a Dependabot bump of a composite action, for example) does not fit
([#152](https://github.com/matabar/matabar/issues/152)). So `github-plan` maps
`google.subject` to `gh-run:<run_id>:<run_attempt>:<event_name>` (under 60
bytes, one value per run attempt): in Cloud Audit Logs a plan token's
principal shows that value instead of the branch, and the run id leads to the
ref, actor and workflow in GitHub. `github-apply` and `github-deploy` keep
`assertion.sub`: they accept only `refs/heads/main`, whose `sub` is at most 64
bytes. Changing a provider's `google.subject` changes no access, as long as no
binding uses `principal://.../subject/...`; do not add one.

It also keeps the project roles of the deleted `firebase-adminsdk-fbsvc@`
removed (see "Firebase service account and Hosting permissions").

CI never plans or applies this unit. There are no JSON service-account keys.
The GitHub repository variables that point CI at these identities
(`WIF_PLAN_*`, `WIF_APPLY_*`, `WIF_DEPLOY_*`) are managed by the GitHub unit
from `env.hcl` (see "GitHub repositories"). A change of a pool, provider or
service account id here must be matched there.

`bootstrap/github-wif/terraform.tfstate` is gitignored and copied to
`bootstrap-backup/` by the unit's `after_hook` (see "Bootstrap and cutover").
Losing both copies means importing the pool and service accounts.

## Cloud Run foundation (owner steps, bootstrap tier)

Phase 1 of [#64](https://github.com/matabar/matabar/issues/64) ([#65](https://github.com/matabar/matabar/issues/65)) hosts the app `apps/home` on Cloud Run in `europe-west4`. The prerequisites below sit in the two bootstrap-tier units, so **the owner applies them locally and CI never does**. The units that use them (Artifact Registry, the Cloud Run service, the domain mapping) are CI-applied and arrive in later pull requests; do not merge those before these steps are done.

What the bootstrap change contains:

- `projects/matabar-prod/project` enables `run.googleapis.com` and `artifactregistry.googleapis.com`.
- `bootstrap/github-wif` adds:
  - **Apply roles** `roles/artifactregistry.admin` and `roles/run.admin` for the apply service account, so the CI-applied units can create the repository and the service (including the public invoker binding). It gets **no** service-account admin role: CI must not be able to rewrite service-account IAM, including its own trust.
  - **Plan roles** `roles/run.viewer` and `roles/artifactregistry.reader` for the read-only plan service account, plus the custom role `planRunReader` (`run.domainmappings.get|list`, `artifactregistry.repositories.getIamPolicy`), so pull-request and drift plans of the Cloud Run units can refresh their resources. Without them those plans fail with 403.
  - **The runtime service account** `home-run`, created here; its only role is `homeAuthUsers` (see "Sign-in foundation"). The apply and deploy service accounts get `roles/iam.serviceAccountUser` on this one account only, so they can attach it to the Cloud Run service and deploy revisions as it; the later units need no further service-account grant. The Cloud Run unit refers to it by its fixed id (`home-run`), never by an output.
  - **A custom role** `runDomainMappingsAdmin` (`run.domainmappings.create|delete|get|list|update`) for the apply service account. Google documents that predefined Cloud Run roles do not cover domain mappings and names `Project > Editor`; the custom role keeps the grant narrow. The permission names could not be checked without credentials. If the apply fails with an invalid permission, correct `domain_mapping_permissions` in the module; as a last resort grant `roles/editor` to the apply service account instead (Trivy flags that as GCP-0007, so it would need an inline ignore with the reason).
  - **A deploy identity**: service account `github-deploy-home` and a provider `github-deploy` in the existing pool. The provider accepts only tokens from `refs/heads/main` of this repository whose `job_workflow_ref` is `.github/workflows/deploy-home.yml`; the service account is bound to that workflow ref only (the plan and apply providers do not map `job_workflow_ref`, so their tokens cannot use it, and the deploy provider maps neither `repository` nor `environment`, so its tokens match neither the plan nor the apply binding). The deploy workflow must never use the `pull_request_target` trigger, which runs on the default branch and would satisfy the condition. It has no project roles: the repository and service grants are made by the units that create those resources. It never runs OpenTofu and has no `production` approval, so a merge to `main` that changes the app deploys it.

Owner steps, in order:

1. Apply the two units with user credentials, as in "Bootstrap and cutover":
   ```bash
   terragrunt --working-dir infra/live/prod/gcp/europe-west3/projects/matabar-prod/project apply
   terragrunt --working-dir infra/live/prod/gcp/europe-west3/bootstrap/github-wif apply
   ```
   Read the plan first: the project unit should only add two services; `github-wif` should add the custom role, its IAM member, a second custom role (`planRunReader`) and its member, four project role members (two apply, two plan), the deploy and runtime service accounts, the deploy provider and its binding, and two act-as bindings on the runtime account. Nothing existing changes or is destroyed.
2. The `WIF_DEPLOY_PROVIDER` and `WIF_DEPLOY_SERVICE_ACCOUNT` repository variables are managed by the GitHub unit (see "GitHub repositories"); nothing is copied by hand.
3. Make the apply service account a verified owner of `matabar.online` with the Site Verification API (done for `matabar.online` on 2026-12-02; a one-time fact, see "Outside code"). Cloud Run only lets a verified owner create a domain mapping, and the API verifies the domain for the service account itself, so no Search Console sign-in is involved. `siteverification.googleapis.com` is enabled by the project unit. Impersonating the apply service account needs `roles/iam.serviceAccountTokenCreator` on it, which nobody holds: add it for the owner in `github-wif` in a pull request (a binding with an IAM condition that expires), apply, make the calls, and remove it in a second pull request (on 2026-12-02 it was added and removed with `gcloud` instead; see "Outside code"). As the apply service account (with the OAuth scope `https://www.googleapis.com/auth/siteverification`), request a token for the domain (`getToken` with `verificationMethod: DNS_TXT`, site type `INET_DOMAIN`), publish the returned value in the DNS unit's `apex_txt` record set in a pull request (`site_verification_txt`; a second token goes into the same set's `rrdatas`; see "DNS"), and once the Deploy has applied it call `webResource.insert?verificationMethod=DNS_TXT` with the site `{"type": "INET_DOMAIN", "identifier": "matabar.online"}`. The token is tied to the verifying identity: do not use one shown to another account. The ownership itself is not in code and stays a one-time fact (decided 2026-12-03; see "Outside code").

   **Keep the apex TXT record.** It is the proof of ownership; deleting it can end the verification, and the next apply of a mapping would fail. It was first added by hand (2026-12-02) and is now the `apex_txt` record set of the DNS unit, adopted with an `import` block ([#100](https://github.com/matabar/matabar/issues/100)). Never remove its value from `site_verification_txt`. `siteverification.googleapis.com` is in `project_services` in `infra/live/prod/env.hcl` (see "Outside code").
4. Tell the orchestrating session or the pull request that this is done. The apply refreshes the copy of `github-wif/terraform.tfstate` under `bootstrap-backup/` by itself (see "Bootstrap and cutover").

Cloud Run domain mappings are a preview feature; `europe-west4` is a supported region.

## Sign-in foundation (owner steps, bootstrap tier)

Phase 3 of [#64](https://github.com/matabar/matabar/issues/64) ([#67](https://github.com/matabar/matabar/issues/67)) adds Google sign-in with GCP Identity Platform. As with the Cloud Run foundation, the prerequisites sit in the two bootstrap-tier units: **the owner applies them locally and CI never does**. The CI-applied `identity-platform` unit comes in a later pull request; its plan fails with 403 until these are applied.

What the bootstrap change contains:

- `projects/matabar-prod/project` enables `identitytoolkit.googleapis.com` (Identity Platform; initializing it needs the project's billing, which is already linked), `secretmanager.googleapis.com` (the OAuth client secret) and `apikeys.googleapis.com` (the browser API key of the sign-in page).
- `bootstrap/github-wif` adds:
  - **Apply roles** for the `identity-platform` unit. Two custom roles:
    - `identityPlatformConfigAdmin`: `firebaseauth.configs.create|get|update|getSecret`. It covers initializing Identity Platform and configuring the Google provider. (Later also `firebasehosting.sites.get|update`; see "Firebase service account and Hosting permissions".) `roles/identityplatform.admin` would also give CI every user and the power to create sessions.
    - `secretContainersAdmin`: secrets `create|get|list|update|delete|getIamPolicy|setIamPolicy` and versions `get|list|access`. CI can create the secret container, grant access to it and read the value for the provider. It cannot add, disable or destroy versions; `roles/secretmanager.admin` could.

    Plus `roles/serviceusage.apiKeysAdmin` for the browser key.
  - **Plan roles** `roles/secretmanager.viewer` (secret metadata and IAM policy) and `roles/serviceusage.apiKeysViewer`. The custom role `planRunReader` gains `firebaseauth.configs.get` and `firebaseauth.configs.getSecret`, because refreshing the Google provider configuration returns its client secret. The predefined viewer roles lack `getSecret` and include user data. As a result, the plan identity can read the OAuth client secret, so a pull-request branch in this repository could print it through a modified plan; fork pull requests get no credentials. This is accepted for this low-value secret.
  - **Runtime role** for `home-run`: a custom role `homeAuthUsers` with `firebaseauth.users.createSession`, `.get`, `.update` and `.delete`. This is the narrowest grant that lets the app create session cookies, check revocation, revoke sessions and delete a user. The nearest predefined role, `roles/firebaseauth.admin`, also manages the configuration. The app uses the Cloud Run metadata credentials. It has no key and reads no secret. It stays in this unit because the CI apply identity cannot set project IAM.

Owner steps, in order:

1. Apply the two units with user credentials and read the plans first:
   ```bash
   terragrunt --working-dir infra/live/prod/gcp/europe-west3/projects/matabar-prod/project apply
   terragrunt --working-dir infra/live/prod/gcp/europe-west3/bootstrap/github-wif apply
   ```
   Expected plans:
   - The project unit adds three services.
   - `github-wif` adds three project role members (one apply, two plan) and three custom roles with their members (`homeAuthUsers`, `identityPlatformConfigAdmin`, `secretContainersAdmin`). It updates `planRunReader` in place (two more permissions, new description) and the runtime account's description.
   - Nothing is destroyed.
2. Tell the orchestrating session or the pull request that this is done (the apply refreshes the `bootstrap-backup/` copy of the state by itself).

## Firebase service account and Hosting permissions (bootstrap tier)

[#100](https://github.com/matabar/matabar/issues/100), gap 5 and the permissions for gaps 4 and 6.2. All in `bootstrap/github-wif`, which owns the project's service accounts and project IAM (CI must not administer either):

- **`firebase-adminsdk-fbsvc@`** was created by Firebase when it was added to the project (2026-12-02), with project-wide `roles/iam.serviceAccountTokenCreator` (it could mint tokens for every service account, the apply identity included) and `roles/firebase.sdkAdminServiceAgent`. It was disabled with `gcloud` the same day, then adopted disabled by this unit ([#106](https://github.com/matabar/matabar/pull/106)). Nothing in this repository uses it, and Google sign-in was confirmed working with it disabled (2026-12-03), so it is **deleted** ([#95](https://github.com/matabar/matabar/issues/95) 3.1). Firebase creates this account when a project is created or Firebase is added to one; adding Firebase again would bring it back.
- Two `google_project_iam_member_remove` resources (`firebase_admin_sdk_token_creator`, `firebase_admin_sdk_service_agent`) keep both roles removed for that account id (`firebase_admin_sdk_service_account_id`). If Firebase ever creates the account again and grants either role, the owner's next plan of this unit shows it. Google keeps a deleted account restorable for 30 days (`gcloud iam service-accounts undelete`), but restoring it would contradict this code: change the code instead.
- **Deletion order.** The `roles/firebase.sdkAdminServiceAgent` binding must be removed before the account is deleted, or the project policy keeps a `deleted:serviceAccount:` entry. OpenTofu does not order the destroy of the account (removed from the configuration) after the create of the binding removal, so the owner applies in two steps (see "Owner steps" below).
- **Plan identity**: `planRunReader` gains `firebasehosting.sites.get` (plans of the Firebase Hosting site in `identity-platform`) and `serviceusage.services.list` (the drift check of the enabled API set).
- **Apply identity**: `identityPlatformConfigAdmin` gains `firebasehosting.sites.get` and `firebasehosting.sites.update`, for the same Hosting site. The default site cannot be created or deleted.

Owner steps:

1. Remove the binding first, with user credentials (see "Bootstrap and cutover"):
   ```bash
   terragrunt --working-dir infra/live/prod/gcp/europe-west3/bootstrap/github-wif apply -target=google_project_iam_member_remove.firebase_admin_sdk_service_agent
   ```
   Expected plan: **1 to add** (`google_project_iam_member_remove.firebase_admin_sdk_service_agent[0]`), 0 to change, 0 to destroy. OpenTofu warns that the apply is targeted; that is expected here.
2. Then apply the whole unit:
   ```bash
   terragrunt --working-dir infra/live/prod/gcp/europe-west3/bootstrap/github-wif apply
   ```
   Expected plan: 0 to add, 0 to change, **1 to destroy** (`google_service_account.firebase_admin_sdk[0]`).
3. Check that `gcloud projects get-iam-policy matabar-online-prod` names no `firebase-adminsdk` member, that `https://matabar.online/__/auth/handler` still returns 200, and that a plan of the unit shows no changes. Then tell the orchestrating session or the pull request.

## Cloud Run service (`home`)

Two CI-applied units in `europe-west4` (see "Cloud Run foundation" for the bootstrap prerequisites they rely on):

- `artifact-registry`: the Docker repository `home`. The deploy service account may push (`roles/artifactregistry.writer` on this repository only). Cleanup policy: keep the 10 most recent versions, delete anything older than 30 days. Reading is the Cloud Run service agent's job; it works in the same project without a grant.
- `cloud-run/home`: the Cloud Run v2 service `home`: scale to zero, at most 2 instances, 1 CPU and 512 Mi, runs as the runtime service account `home-run` (created by `github-wif`; its only role is `homeAuthUsers`). **Unauthenticated invocations are allowed on purpose** (`allUsers` has `roles/run.invoker`): it is a public website. The Trivy checks in this repository have nothing for Cloud Run, so no exception is needed; if a future Trivy version adds one, put a single inline `#trivy:ignore` with this reason on that resource. The deploy service account gets `roles/run.developer` on this service only (it cannot change its IAM policy).

**Who owns the running image.** OpenTofu creates the service with Google's public `hello` image as a placeholder and ignores later changes to the image, revision name and client fields (`lifecycle.ignore_changes`). The deploy workflow (`.github/workflows/deploy-home.yml`) builds `apps/home`, pushes it to this repository tagged with the commit and deploys it as a new revision. A plan therefore stays clean after each deploy, and an OpenTofu apply never rolls the site back to the placeholder. The same holds for a rollback (`deploy-home.yml` dispatched with `image_tag`, see [`apps/home/README.md`](../apps/home/README.md#roll-back)): it only deploys an older image as a new revision. The module sets no `traffic` block and the rollback does not change traffic, so it stays "latest revision, 100 %"; the extra service labels the deploy action sets (`managed-by`, `commit-sha`) are not drift, because the provider manages only the labels in the configuration. Do not move traffic by hand or with `revision_traffic`: a pinned revision would stop later deploys from going live. Everything else about the service (scaling, CPU, memory, ingress, IAM) is OpenTofu's and is changed here.

The service ran from the placeholder until the first deploy (the deploy workflow, run once from the Actions tab).

### Production addresses `matabar.online` and `www.matabar.online`

Phase 2 of [#64](https://github.com/matabar/matabar/issues/64) ([#66](https://github.com/matabar/matabar/issues/66)). `cloud-run/apex-domain` and `cloud-run/www-domain` map the apex and `www` to the service `home`. The apply service account is already a verified owner of `matabar.online`, so they need no owner step. (Their remote state was seeded by hand with `init` before the plan identity could create a new unit's state; see "State Backend".)

The mappings were created before the cutover, while DNS still pointed at the old host. Their `resource_records` list the records the DNS unit publishes; the cutover copied them. Google issues each managed certificate only after DNS points at it, so HTTPS on the apex fails for roughly 15 to 40 minutes after the cutover apply (plus resolver caching of the old records, TTL 3600). `www` is served by the same app, which redirects it to the apex (see `apps/home/README.md`).

### Retired: the static host and the preview address

Phase 2 of [#64](https://github.com/matabar/matabar/issues/64) ([#66](https://github.com/matabar/matabar/issues/66)) retired the former static hosting of the site and the temporary preview address `home.matabar.online`. The DNS unit lost the `home` CNAME and the challenge TXT record, the GitHub unit lost its static-hosting resources and the `terraform_data` helper, and the `cloud-run/home-domain` unit was deleted. CI never destroys a removed unit, so the mapping was destroyed by hand with `terragrunt destroy` before the unit was deleted. The apply service account was already a verified owner of `matabar.online`, which is what the apex and `www` mappings need. The units refer to the runtime and deploy service accounts by their fixed addresses in `infra/live/prod/env.hcl`, never by `github-wif` outputs (that unit has local state), and list the bootstrap units in `dependencies` for ordering only.

## The one console exception: Google Auth Platform

Every cloud resource and setting is managed by OpenTofu, and nothing is made or changed in the Google Cloud console, with one exception, which the owner accepted on 2026-12-03 ([#67](https://github.com/matabar/matabar/issues/67)). Google sign-in needs two things that no Google API and no OpenTofu resource can create, so they are made once in the Google Cloud console, in project `matabar-online-prod`:

1. **Google Auth Platform configuration** (Branding, Audience, Data access):
   - **Branding**: the app name, user support email, developer contact email, home page `https://matabar.online/`, privacy policy `https://matabar.online/privacy`, terms `https://matabar.online/terms`, and the authorized domain `matabar.online`. Brand verification, if ever wanted, is part of this too (it also needs the owner's own Search Console ownership of `matabar.online`; see "Sign-in").
   - **Audience**: user type External, the publishing status (Testing or In production, and the switch between them), and the list of test users while in Testing.
   - **Data access**: only the scopes `openid`, `email` and `profile`.
2. **One OAuth 2.0 client**, of type Web application, with JavaScript origin `https://matabar.online` and redirect URI `https://matabar.online/__/auth/handler`, including rotating its secret (then add the new value as a Secret Manager version). Google deletes OAuth clients unused for six months; sign-ins keep this one in use.

**Open item (2026-12-03):** the client has two secrets. The first was never captured, so the owner added a second, which is the one in Secret Manager (version 1). Once sign-in is confirmed to work, disable and then delete the first secret on the client in the console; it is part of this exception.

Nothing else may be created or changed in the console. The other hand-run steps are scripted commands, not console changes, and are documented where they apply: the bootstrap-tier applies, the one-time `initializeAuth` call and adding the secret value. "Outside code" below lists everything else that is not managed by OpenTofu. Every other resource and setting, including what uses the client, is code: the Google provider in Identity Platform (`google_client_id` in the `identity-platform` unit), the Secret Manager secret that holds the client secret, and its IAM. The client ID is public and committed. The client secret goes from the console straight into Secret Manager with `gcloud secrets versions add`, never through the repository (see "Sign-in"). The drift plan cannot see the console-made items: a change to them shows up only as a sign-in failure.

Why no code can do this (checked 2026-12-03, `hashicorp/google` and `google-beta` 8.12.0):

- **IAP OAuth Admin API** (`google_iap_brand`, `google_iap_client`). Google shut the API down on 2026-03-19, and it was closed to new projects from 2026-01-19 ([IAP deprecations](https://docs.cloud.google.com/iap/docs/deprecations), [programmatic OAuth clients](https://docs.cloud.google.com/iap/docs/programmatic-oauth-clients)). Provider 8.0.0 removed both resources; its upgrade guide says brands and OAuth clients must be configured in the console. It could never have done this job anyway. It made only internal brands, which need an organization, and this project has none. Its clients were locked to IAP, with no redirect URIs of our own.
- **IAM OAuth clients** (`google_iam_oauth_client`, `google_iam_oauth_client_credential`). These are for Workforce Identity Federation users only, and work "only with Identity-Aware Proxy and Looker". Ordinary Google accounts cannot sign in with them. The same Google page sends standard OAuth 2.0 client IDs to the console ([workforce OAuth apps](https://docs.cloud.google.com/iam/docs/workforce-manage-oauth-app)).
- **Google Auth Platform.** No public API exists for branding, audience, publishing status, test users, scopes or standard clients. Google's help pages describe only the console ([manage OAuth clients](https://support.google.com/cloud/answer/15549257)).
- **Firebase's automatic client.** Firebase creates a client when Google sign-in is enabled, but only in its console flow. The public `defaultSupportedIdpConfigs` API, and `google_identity_platform_default_supported_idp_config`, require a client ID and secret supplied by us.

If Google publishes an API for any of these, move that item into code and shrink this list.

## Outside code: one-time facts and decisions

[#100](https://github.com/matabar/matabar/issues/100) inventoried everything in this stack that exists, or was removed, because someone used the console, `gcloud`, `gh` or a REST call instead of OpenTofu. Adopted into code so far: the apex TXT record, the API set (with a drift check), Firebase on the project and its Hosting site, the deleted `firebase-adminsdk-fbsvc@` account and its removed role grants, the backup of the bootstrap state, CI's GitHub token (two GitHub Apps instead of a personal access token), the repository variables CI reads (`WIF_*`, the Apps' client IDs), and the repository's security settings, Actions permissions and labels. Also in code since then: the default Compute service account's deletion, the seeding of a new CI unit's state (no hand `init`), and Nx targets for the bootstrap units. What remains outside code is below, each with the owner's decision; no decision is open. These items change only by their documented steps. Anything new that is made by hand is brought into code (with an `import` block where something exists), never left as it is.

### One-time facts (nothing to adopt)

Rebuilding the project repeats them; the drift plan cannot see them.

- **`initializeAuth`** (owner, `curl`, 2026-12-02). It enabled Identity Platform and, as a side effect, added Firebase to the project. The configuration is imported by `identity-platform` ([#92](https://github.com/matabar/matabar/pull/92)), Firebase by the project unit.
- **Site Verification ownership** of `matabar.online` by `github-tf-apply@` (`getToken` and `webResource.insert`, 2026-12-02; see "Cloud Run foundation", step 3). The TXT record is code; the ownership stays a one-time fact (decided 2026-12-03): `google_site_verification_web_resource` can be read only by a verified owner of the property, and Site Verification has no read-only role, so the plan identity would need full ownership (it could add and remove owners) to plan it. For it, the owner held `roles/iam.serviceAccountTokenCreator` on the apply service account from 11:01 to 11:04 that day (added and removed with `gcloud`); none remains.
- **`siteverification.googleapis.com`** was first enabled with `gcloud` (2026-12-02); it is now in `project_services`.
- **The Firebase auto-created browser key** was deleted with `gcloud services api-keys delete` (2026-12-02); Google purges it 30 days later (see "Sign-in").
- **`cloud-run/home-domain`** was destroyed with a local `terragrunt destroy` before its unit was deleted ([#66](https://github.com/matabar/matabar/issues/66)). Through OpenTofu, but run by hand, because CI never destroys a removed unit.
- **Removals with `gcloud` during the cleanup of [#95](https://github.com/matabar/matabar/issues/95)** (2026-12-02): `roles/editor` was removed from the default Compute Engine service account and the account was deleted; four service agent bindings were removed (Compute twice: `compute.serviceAgent` and `compute.instanceGroupManagerServiceAgent`; Container Registry; Pub/Sub); 26 APIs were disabled (`compute`, `containerregistry`, `pubsub`, the BigQuery family and others; list in #95). These come back only if their APIs are enabled again, which the `project-checks` drift check reports. The project unit records the deletion in code (`google_project_default_service_accounts`, see "Project identity").

### Not in code (no API, or kept out by decision)

- **Google Auth Platform and the OAuth client**: see "The one console exception" (decided by the owner, [#67](https://github.com/matabar/matabar/issues/67)).
- **GitHub Apps** `matabar-infra-plan` and `matabar-infra-apply`, owned by `matabar`, private, installed on `matabar/matabar` only, with the permissions in "GitHub repositories" (decided 2026-12-03; they replaced the fine-grained personal access token `GH_ADMIN_TOKEN`, which was deleted and revoked the same day). GitHub has no API to register an App or create its private key, and a `github_actions_secret` would put the key in state. The keys are environment secrets, so only jobs on `main` can read them: `GH_PLAN_APP_PRIVATE_KEY` in `github-plan` (drift and Deploy plans), `GH_APPLY_APP_PRIVATE_KEY` in `production` (the approved apply). Both environments are created by the GitHub unit. The client IDs are the repository variables `GH_PLAN_APP_CLIENT_ID` and `GH_APPLY_APP_CLIENT_ID`, managed by the GitHub unit (see "Actions variables"); on a new App, put its client ID there in a pull request. To create one, open `https://github.com/settings/apps/new` with the name, `public=false` and the permissions as URL parameters (plan App `administration=write&actions=read&issues=read`, apply App `administration=write&actions=read&issues=write`; set Variables in the form, and leave the webhook's "Active" box unticked), create it, generate a private key, install it on `matabar/matabar` only, then store the keys without printing them:

  ```bash
  gh secret set GH_PLAN_APP_PRIVATE_KEY --repo matabar/matabar --env github-plan < <downloaded .pem>
  gh secret set GH_APPLY_APP_PRIVATE_KEY --repo matabar/matabar --env production < <downloaded .pem>
  ```

  Delete the `.pem` files afterwards. Rotation: generate a new key on the App's page, store it with the same `gh secret set`, re-run the Deploy workflow, then delete the old key on the App's page.
- **The registrar (Namecheap)**: the four Cloud DNS name servers and the DS record (key tag, algorithm 13, digest type 2) were entered in Namecheap's web UI. The `namecheap/namecheap` provider has no DS resource, and its API only answers allow-listed client IPs, so it cannot run in CI. Both change only when the zone is recreated or its key-signing key rotates; `dnssec_ds_records` (DNS unit output) gives the DS values. Decided 2026-12-03: both stay manual. A local-only unit for the name servers would need a Namecheap API key and an IP allow-list, both made by hand, for values that almost never change.
- **The creator's `roles/owner`** on the project, granted by Google at creation. The member is an email address, which this public repository does not hold. It is the break-glass access to everything else. Decided 2026-12-03: it stays the creator grant, outside code.

### Decisions ([#100](https://github.com/matabar/matabar/issues/100))

What the owner decided for each gap the inventory left open (2026-12-03):

- **Site Verification web resource** (gap 2): stays a one-time fact (above).
- **`firebase-adminsdk-fbsvc@`** (gap 5, [#95](https://github.com/matabar/matabar/issues/95) 3.1): deleted, with both role bindings removed (see "Firebase service account and Hosting permissions").
- **The deleted default Compute service account** (gap 7): stated in code in the project unit (`google_project_default_service_accounts`, see "Project identity").
- **`roles/owner`** (gap 8): stays the creator grant (above).
- **CI's GitHub token** (gap 10): two GitHub Apps replaced `GH_ADMIN_TOKEN` (above, and "GitHub repositories").
- **Registrar name servers** (gap 12): stay manual with the DS record (above).
- **Seeding the state of a new CI unit** (gap 14): the plan identity creates a new unit's empty state through two conditional custom roles (see "State Backend"); no hand `init`.
- **The bootstrap tier** (gap 15): stays local and owner-applied, backed up automatically, run in order by `infra:bootstrap-plan` / `infra:bootstrap-apply` (see "Bootstrap and cutover"); no scheduled local plan and no move of its state.

## Sign-in (`identity-platform`)

Phase 3 of [#64](https://github.com/matabar/matabar/issues/64) ([#67](https://github.com/matabar/matabar/issues/67)). The CI-applied unit `europe-west3/projects/matabar-prod/identity-platform` manages:

- **Identity Platform** (`google_identity_platform_config`). The owner initializes it once (owner step 2 below) and the unit imports it with an `import` block. The apply identity does not create it: `initializeAuth` also adds Firebase to the project, which needs `firebase.projects.update` and `serviceusage.services.enable` (the first apply failed with `403 INSUFFICIENT_PERMISSION`; the audit log showed `AddFirebase` denied `firebase.projects.update`). Those would be standing rights used once, and the second would let the apply identity turn on any API. After the import the apply identity only reads and updates the configuration and the Hosting site below (`identityPlatformConfigAdmin`). The configuration can never be deleted. The only authorized domain is `matabar.online`. Email, phone and anonymous sign-in are off, so Google is the only method.
- **The OAuth client secret's container**, Secret Manager secret `google-oauth-client-secret`, with automatic replication. OpenTofu never sets its value. The plan identity gets `roles/secretmanager.secretAccessor` on this secret only, because it reads the value while planning the Google provider. The apply identity reads it through the custom role `secretContainersAdmin`. The app never reads it. The plan identity can therefore read the secret (here and through `firebaseauth.configs.getSecret`), so any pull-request branch in this repository could print it through a modified plan. Fork pull requests get no credentials; this is accepted for this low-value secret.
- **The Google provider** (`google.com`), configured with the public client ID (`google_client_id` in the unit: the console-made Web client "matabar.online home", see "The one console exception") and the secret from Secret Manager. Setting `google_client_id` to null turns it off. The secret version must exist before a plan with the provider on: the plan reads it. **The secret is stored in state**: provider 8.12.0 has no write-only `client_secret` for this resource, and the ephemeral secret-version resource cannot feed a normal attribute. The state bucket is private and the owner accepted this. Plans show the value as sensitive.
- **The Firebase Hosting default site** `matabar-online-prod` (`google_firebase_hosting_site`, `google-beta` provider, `hosting_site_id`). Firebase created it when it was added to the project; it serves `https://matabar-online-prod.firebaseapp.com/__/auth/*`, which `apps/home` proxies for sign-in. A default site cannot be created or deleted, so the module adopts it with an `import` block ([#100](https://github.com/matabar/matabar/issues/100)) and `prevent_destroy`. `app_id` stays unset: linking a web app would change what the site serves. The plan identity reads it (`firebasehosting.sites.get` in `planRunReader`), the apply identity reads and updates it (`identityPlatformConfigAdmin`).
- **A browser API key** `home-web` for the client SDK on the sign-in page. It may call only `identitytoolkit` and `securetoken`, and only from `https://matabar.online/*`. It is public by design and is committed in `apps/home`. Read it with `gcloud services api-keys get-key-string "$(terragrunt output -raw api_key_name)"`.

Prerequisites: the bootstrap change in "Sign-in foundation", applied by the owner.

The authorized domains and the API key's referrers replace Identity Platform's defaults (`localhost`, `<project>.firebaseapp.com`, `<project>.web.app`). Sign-in against the real project therefore works only from `https://matabar.online`; local development of `apps/home` runs without real credentials.

**After initializing Identity Platform, check for a second API key** (on a rebuild). Initialization may create a project key of its own (the configuration exposes `client.api_key`); list keys with `gcloud services api-keys list --project matabar-online-prod`. A key besides `home-web` is outside code: adopt it into the unit with an `import` block, or delete it and record that in "Outside code" (as was done on 2026-12-02, below).

Owner steps, in order (the unit stops at each one that needs the owner):

1. **State**: nothing to do; the unit's first CI plan creates it (see "State Backend").
2. **Initialize Identity Platform** once, before the unit's import is planned. This is the call the provider would make, with the owner's own credentials (the token stays in a header and is not printed):
   ```bash
   curl -sS --fail-with-body -X POST -H "Authorization: Bearer $(gcloud auth print-access-token)" -H "X-Goog-User-Project: matabar-online-prod" --json '{}' https://identitytoolkit.googleapis.com/v2/projects/matabar-online-prod/identityPlatform:initializeAuth
   ```
   Rebuilding the project repeats this step.
3. **Google Auth Platform** (console, project `matabar-online-prod`):
   - **Branding**: app name `matabar.online`; user support email (your Google account email or a Google Group you manage; it is shown to people signing in and is never committed); developer contact email; home page `https://matabar.online/`; privacy policy `https://matabar.online/privacy`; terms `https://matabar.online/terms`; authorized domain `matabar.online`.
   - **Audience**: External.
   - **Data access**: only `openid`, `email` and `profile`.
   - **Clients**: create a Web application client with JavaScript origin `https://matabar.online` and redirect URI `https://matabar.online/__/auth/handler`. `apps/home` serves `/__/auth/*` by proxying it to `matabar-online-prod.firebaseapp.com`, so Google shows `matabar.online` and sign-in works in browsers that block third-party storage.
   - The client ID is public: put it in the unit's `google_client_id` in a pull request.
4. **Add the secret value** after the unit's first apply, without echoing it or leaving it in shell history:
   ```bash
   read -rs S && printf %s "$S" | gcloud secrets versions add google-oauth-client-secret --project matabar-online-prod --data-file=- ; unset S
   ```
   To rotate the secret, add a new version the same way, then re-run the Deploy; the data source reads the latest version.
5. **Publish** the app (Google Auth Platform, Audience, Publish app) once the privacy and terms pages are live. With only basic scopes no review is required. Without brand verification Google shows the domain instead of the app name. Brand verification is optional and needs the owner's own Search Console ownership of `matabar.online`; the existing ownership belongs to the apply service account.

Second-key check, result (2026-12-03): initialization created "Browser key (auto created by Firebase)", unrestricted, with a broad Firebase API list. The owner deleted it, so only `home-web` remains. The configuration's `client.api_key` still names the deleted key. The sign-in design does not use it: the sign-in page in `apps/home` (added by the login pull request of #67) passes `home-web` to the auth handler. The handler could only pick up another key from `/__/firebase/init.json`. `apps/home` does not proxy that path (Next answers 404), and on `firebaseapp.com` it returns 404 too (checked 2026-12-03): the project has the Firebase Hosting default site above but no Firebase web app.

## Plan, deploy and drift

The infra jobs `fmt`, `validate`, `tflint`, `trivy`, and `plan / terragrunt`
run only when `infra` is affected (Nx decides: see the root README; the four checks are `infra` targets in `infra/project.json`, run with `bun --bun nx run infra:<target>`). Otherwise they report as skipped, which
counts as passing. Validate uses `-backend=false` and the committed provider
lock. `plan` uses Workload Identity and does not lock state.

**Unit selection** is Terragrunt's own Git filter, set by the workflow as `TG_FILTER=...[<base>...HEAD]`: the units that changed between the base revision and `HEAD`, plus the units that depend on them. The base is the pull request base SHA, `origin/main` on a branch push, and `github.event.before` on `main`. A unit counts as changed when its own files change or a file it reads changes (Terragrunt tracks reads: `root.hcl`, `env.hcl`, `region.hcl`, `provider.hcl`, and the files of a local module it sources). Nothing script-side computes this. An unknown base revision fails the run instead of silently planning nothing. On a branch push behind `main` the diff is two-dot, so it can also select units that only `main` changed (plan only; pull requests and Deploy are exact). Because the filter is Git-based, Terragrunt runs each selected unit once, in a temporary Git worktree of `HEAD`; state prefixes (`path_relative_to_include()`) and `get_repo_root()` resolve there exactly as in a normal checkout.

- A change under `infra/` that no unit reads selects no unit, and the plan is empty.
- A change to CI tooling (`.github/scripts/`, the workflows) or to `flake.nix` or `flake.lock` selects no unit either, so a tool bump PR shows an empty plan. This is deliberate: the `validate` job runs on every unit when a tool version changes (Nx marks every project affected for a change to CI config, `flake.nix` or `flake.lock`, which are in the `default` input; `validate` checks the configuration with `-backend=false`, it is not a plan), and the daily drift plan plans every unit and opens an issue if a tool or workflow change altered a plan. Run the Deploy or Drift workflow from the Actions tab for an immediate full plan.
- A unit deleted in the range is **not** planned or applied: Terragrunt excludes it unless `--filter-allow-destroy` is given, and CI never passes that flag. Destroying a removed unit stays a deliberate manual step.
- The three bootstrap units exclude themselves when `CI=true` (local state). The GitHub unit excludes itself when `GITHUB_TOKEN` is empty. The workflow sets it to a token of the plan App (plan) or the apply App (apply); a plan gets the plan App's key only in the `github-plan` environment (drift and Deploy plans on `main`), so pull request and branch-push plans run with it empty and leave the GitHub unit out; a GitHub change is first planned by the Deploy plan, before the `production` approval. A drift or Deploy plan without the key fails at the token step instead of leaving the unit out. An apply without the apply App's key fails at the token step instead of skipping the unit after an approved plan; that blocks every apply, also one that touches no GitHub resource, until the key is stored.
- `plan` and `apply` are Nx targets (`infra:plan`, `infra:apply`, uncached). Each checks the Workload Identity settings (`require-workload-identity.sh`), then runs `terragrunt-ci.sh`. The reusable workflow `terragrunt-run.yml` installs tools and Nx (`setup-nx` with `set_shas: "false"`) before authenticating, then makes one call, `bun --bun nx run infra:<mode> --skip-nx-cache --loadDotEnvFiles=false`, with `NX_NO_CLOUD`, `NX_DAEMON=false` and `NX_LOAD_DOT_ENV_FILES=false`. Order of its steps: checkout, fetch main, setup tools and Nx, Google auth, App token, `nx run`, upload log. The rules for Nx in a credentialed job are in [AGENTS.md](../AGENTS.md#ci-workflows). Run locally with `TG_FILTER=... PROVIDER=x SERVICE_ACCOUNT=y bun --bun nx run infra:plan` (it writes `.github/ci-out/plan.md`; a failing unit exits non-zero).
- `terragrunt-ci.sh` is the only custom code that runs Terragrunt. It runs `terragrunt run --all`, sets the `changes` output by searching the log for `Plan: N to ...`, and renders `plan.md`. The run report has per-unit results but no "has changes" field, and `-detailed-exitcode` cannot be used: the aggregate exit code is 2 even when another unit failed with 1, which would hide the failure.

A separate `plan-comment` job, which has no cloud
credentials, posts the log on the pull request with `marocchino/sticky-pull-request-comment`, updating one comment in place (`terragrunt-ci.sh` renders the size-limited `plan.md`). The `drift` issue uses `peter-evans/create-issue-from-file` and `close-issue`; its body is rendered by `render-drift-issue.sh` (below). Fork pull requests get no plan.
The project, state bucket, and GitHub identity units exclude themselves from CI
plan and apply.

Tool versions come from `flake.lock` at the repository root (opentofu, terragrunt, tflint, trivy and the others in the dev shell, from nixpkgs-unstable); Dependabot's `nix` ecosystem bumps it. CI installs Nix with `cachix/install-nix-action` and loads the dev shell with `nicknovitski/nix-develop` (through `setup-nx`, before authentication, with no Nix cache), so the step that runs after authentication downloads nothing. The `plan` check stays red until
the `WIF_PLAN_PROVIDER` and `WIF_PLAN_SERVICE_ACCOUNT` repository variables
exist (the GitHub unit manages them; on a rebuild its first apply is local).

A push to `main` runs Deploy. The `plan` job plans the units changed since
the previous `main` commit (`github.event.before`) with the read-only
identity, so the plan is in the run before anyone approves. When it has
changes, the `apply` job runs in the `production` environment, waits for the
required reviewer, locks remote state, and applies the same units with
`WIF_APPLY_PROVIDER` and `WIF_APPLY_SERVICE_ACCOUNT`. A plan with no changes
skips the apply. A manual run from the Actions tab (`workflow_dispatch`) has no
base revision and plans every unit. The concurrency group
`production-apply` does not cancel an
apply that is already running.

**Project checks.** The CI unit `europe-west3/projects/matabar-prod/project-checks`
has no resources, only a `check` block: it lists the project's enabled APIs
through the Service Usage API (`data "http"` with the plan identity's token,
which is sensitive and redacted in plan output; `serviceusage.services.list`
comes from `planRunReader`) and compares them with `project_bootstrap_services`
plus `project_services` in `env.hcl`. A difference, in either direction, is a
`Check block assertion failed` warning that names the extra and the missing
APIs (an HTTP error status, such as a 403, fails it too; a network error
fails the plan). `terragrunt-ci.sh` counts a failed check as a change, so the daily drift plan opens the
drift issue and a Deploy plan asks for the `production` approval. **The unit
is never applied** (an `exclude` on `apply`): an apply would store the data
sources, including the applying identity's access token, in remote state,
which the plan identity can read. Never apply it by hand either, not even
with `infra:tg` (a single-unit apply ignores the `exclude`): that would store
the owner's token there. A failing check names the differing APIs in the
plan, which lands in public pull-request comments and the drift issue; that
is not secret. Fix the project or the list,
never the check. The unit lists `project` and `github-wif` in `dependencies`
for ordering only. Its remote state was seeded once by hand with `init`
(2026-12-03), before the plan identity could create a new unit's state (see
"State Backend").

A daily plan, also available from the Actions tab, plans every CI-managed
unit. Drift opens or updates an issue titled `Drift detected in matabar`
(one open issue at most, found by `find-open-issue.sh`; label `infra`) and
closes it when the next clean plan runs. The body has the sections of the
change request (intent) form (`.github/ISSUE_TEMPLATE/intent.yml`), so a drift
finding is triaged like any other intent (see [AGENTS.md](../AGENTS.md#planning--strategy)):
**Problem** lists each drifting unit with its `Plan:` summary or failed check,
**Proposed outcome** is a clean full plan, **Affected users and systems** lists
the units, **Constraints** points to the no-console rule and the
`project-checks` rule, and **Open questions** asks, per unit, whether to bring
the live change into code or revert it by applying the code. The plan log
follows in a collapsed block, cut at 55000 bytes (the full log is the run's
`terragrunt-plan` artifact). `render-drift-issue.sh` renders it from
`plan.txt` in the unprivileged `issue` job; it reads the units from the same
log lines `terragrunt-ci.sh` counts as changes, and falls back to "see the
plan log" if Terragrunt's log format stops matching. Closing the issue as not
planned dismisses only that run: the next drift plan opens a new issue while
the drift lasts. Dependabot proposes weekly
updates for GitHub Actions (labels `dependencies`, `ci`) and the pinned
providers (labels `dependencies`, `infra`). One `directories` glob covers every
module under `infra/modules/*/*`, so a new module needs no config change, and
provider bumps across modules arrive as one grouped pull request. Dependabot
only applies labels that already exist; the GitHub unit manages them
(`issue_labels`, see "GitHub repositories"). `CODEOWNERS` requests
review from `@matabar`.
