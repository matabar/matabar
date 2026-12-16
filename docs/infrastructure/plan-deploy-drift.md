# Plan, deploy and drift

The infra checks `fmt`, `validate`, `tflint` and `trivy` (in the `checks` job)
and the `plan / terragrunt` job run only when `infra` is affected (Nx decides:
see [Nx and pull request checks](../development/nx-and-checks.md); the four
checks are `infra` targets in `infra/project.json`, run with
`bun --bun nx run infra:<target>`). Otherwise Nx does not run the checks, and
the plan job reports as skipped, which counts as passing. Validate uses
`-backend=false` and the committed provider lock, and needs no credentials. Its
`validate` step runs with `--no-auto-init`: when a module changes, Terragrunt
marks the unit's existing `.terragrunt-cache` as needing init, the
`init -backend=false` step does not clear that mark, and an auto-init would then
run a full `tofu init` against the GCS backend (#417). `plan` uses Workload
Identity and does not lock state.

**Unit selection** is Terragrunt's own Git filter, set by the workflow as
`TG_FILTER=...[<base>...HEAD]`: the units that changed between the base revision
and `HEAD`, plus the units that depend on them. The base is the pull request
base SHA, and on `main` the commit of the last successful Deploy run (see below;
branch pushes run no checks). A unit counts as changed when its own files change
or a file it reads changes (Terragrunt tracks reads: `root.hcl`, `env.hcl`,
`region.hcl`, `provider.hcl`, and the files of a local module it sources).
Nothing script-side computes this. An unknown base revision fails the run
instead of silently planning nothing. The base on `main` is never
`github.event.before`, so the units of a cancelled, failed or blocked run are
not lost (#239). Because the filter is Git-based, Terragrunt runs each selected
unit once, in a temporary Git worktree of `HEAD`; state prefixes
(`path_relative_to_include()`) and `get_repo_root()` resolve there exactly as in
a normal checkout. Gitignored files, such as the provider mirror, are not in
that worktree: a unit that reads one takes its path from the environment, which
`terragrunt-ci.sh` sets to the checkout
([GitHub repositories](github-repositories.md#installing-the-forks-provider)).

- A change under `infra/` that no unit reads selects no unit, and the plan is
  empty.
- A change to CI tooling (`.github/scripts/`, the workflows) or to `flake.nix`
  or `flake.lock` selects no unit either, so a tool bump PR shows an empty plan.
  This is deliberate: the `validate` check runs on every unit when a tool
  version changes (Nx marks every project affected for a change to CI config,
  `flake.nix` or `flake.lock`, which are in the `default` input; `validate`
  checks the configuration with `-backend=false`, it is not a plan), and the
  daily drift plan plans every unit and opens an issue if a tool or workflow
  change altered a plan. Run the Deploy or Drift workflow from the Actions tab
  for an immediate full plan.
- A unit deleted in the range is **not** planned or applied: Terragrunt excludes
  it unless `--filter-allow-destroy` is given, and CI never passes that flag.
  Destroying a removed unit stays a deliberate manual step.
- Selection stays Terragrunt's: never reintroduce hand-written selection logic,
  and never mix the Git filter with path filters (a unit could then run twice).
- Units skip themselves in CI with an `exclude` block keyed on an environment
  variable, on `plan` and `apply` only, so `validate` still covers every unit:
  the bootstrap units exclude themselves when `CI=true` (local state), and so
  does the provider fork unit `github/terraform-provider-github` (owner token
  only), and the GitHub unit when `GITHUB_TOKEN` is empty, since `validate`
  needs no token. The workflow sets `GITHUB_TOKEN` to a token of the plan App
  (plan) or the apply App (apply); a plan gets the plan App's key only in the
  `github-plan` environment (drift and Deploy plans on `main`), so pull request
  plans run with it empty and leave the GitHub unit out; a GitHub change is
  first planned by the Deploy plan, before the Deploy apply. A drift or Deploy
  plan without the key fails at the token step instead of leaving the unit out.
  An apply without the apply App's key fails at the token step instead of
  skipping the unit after a clean plan; that blocks every apply, also one that
  touches no GitHub resource, until the key is stored.
- `plan` and `apply` are Nx targets (`infra:plan`, `infra:apply`, uncached).
  Each checks the Workload Identity settings (`require-workload-identity.sh`),
  then runs `terragrunt-ci.sh`. The reusable workflow `terragrunt-run.yml`
  installs tools and Nx (`dev-shell-nx` with `set_shas: "false"`) before
  authenticating, then makes one call,
  `bun --bun nx run infra:<mode> --skip-nx-cache --loadDotEnvFiles=false`, with
  `NX_NO_CLOUD`, `NX_DAEMON=false` and `NX_LOAD_DOT_ENV_FILES=false`. Order of
  its steps: checkout, fetch main, set up dev shell and Nx, Google auth, App
  token, `nx run`, upload log. The rules for Nx in a credentialed job are under
  [Nx in credentialed jobs](#nx-in-credentialed-jobs) below. Run locally with
  `TG_FILTER=... PROVIDER=x SERVICE_ACCOUNT=y bun --bun nx run infra:plan` (it
  writes `.github/ci-out/plan.md`; a failing unit exits non-zero).
- `terragrunt-ci.sh` is the only custom code that runs Terragrunt. It runs
  `terragrunt run --all`, sets the `changes` and `destroys` outputs by searching
  the log for `Plan: N to ...` (and `N to destroy`), and renders `plan.md`; keep
  it that small. The run report has per-unit results but no "has changes" field,
  and `-detailed-exitcode` cannot be used: the aggregate exit code is 2 even
  when another unit failed with 1, which would hide the failure.

A separate `plan-comment` job, which has no cloud credentials, posts the log on
the pull request with `marocchino/sticky-pull-request-comment`, updating one
comment in place (`terragrunt-ci.sh` renders the size-limited `plan.md`). The
`drift` issue uses `peter-evans/create-issue-from-file` and `close-issue`; its
body is rendered by `render-drift-issue.sh` (below). Fork pull requests get no
plan. Which units exclude themselves from CI plan and apply is in "Unit
selection" above (the bullet on `exclude` blocks).

Tool versions come from `flake.lock` at the repository root (opentofu,
terragrunt, tflint, trivy and the others in the dev shell, from
nixpkgs-unstable); Dependabot's `nix` ecosystem bumps it. CI installs Nix with
`cachix/install-nix-action` and loads the dev shell from its environment file
([CI dev shell](../development/nx-and-checks.md#ci-dev-shell), through
`dev-shell-nx`, before authentication, with no Nix store cache; the file itself
is cached, saved only on `main`), so the step that runs after authentication
downloads nothing. The `plan` check stays red until the `WIF_PLAN_PROVIDER` and
`WIF_PLAN_SERVICE_ACCOUNT` repository variables exist (the GitHub unit manages
them; on a rebuild its first apply is local).

A push to `main` runs Deploy. Its `base` job, which holds no cloud credentials
and runs no Nx, finds the commit of the last successful Deploy run on a push to
`main` among the latest 100 commits (`nrwl/nx-set-shas`, which needs
`actions: read`), and writes with `deploy-changes.sh` whether the site and
`infra/` changed since then. When nothing under `infra/` changed, the `plan`,
`apply` and `report` jobs are skipped: every file a unit reads is under
`infra/`, so the Git filter would select no unit. This only decides whether to
plan, never which units, so it does not mix a path filter into unit selection; a
failed or blocked run keeps the base back, so its `infra/` change still counts
on the next run, and a "Deploy blocked" issue left open by a skipped plan is
closed by the next run that plans. Otherwise the `plan` job plans the units
changed since that commit with the read-only identity, so the plan is in the run
before anything applies. When it has changes and destroys nothing, the `apply`
job runs in the `production` environment, locks remote state, and applies the
same units with `WIF_APPLY_PROVIDER` and `WIF_APPLY_SERVICE_ACCOUNT`. A plan
with no changes skips the apply. A manual run from the Actions tab
(`workflow_dispatch`), or a push with no successful run among the latest 100
commits, has no base revision and plans every unit. The concurrency group
`production-apply` runs one Deploy at a time and never cancels a run that is
already planning or applying. GitHub keeps only the newest pending run in the
group and cancels the one pending before it. That is why the base is the last
successful run and not the previous commit: the next run also covers the units
of a cancelled run, and of a run whose plan failed, whose apply was blocked or
failed, or whose apply was rejected under the former approval (#239; before the
fix, such units were never applied).

Deploy is also the one workflow that deploys the site on a push to `main`
(#373). Its `home` job calls the reusable `deploy-home.yml` after `plan`,
`apply` and `report`. It runs only when the site changed since the last
successful Deploy (the `base` job decides, with `deploy-changes.sh`; a manual
run deploys it) and either nothing under `infra/` changed, so the plan, apply
and report are skipped and it starts right after `base`, or the plan succeeded,
`report` did not block the run, and the apply succeeded or had nothing to apply.
A failed `home` job fails the run, so the next push covers it again. The job
runs inside the run's `production-apply` group; the deploy itself, its identity,
its own `deploy-home` group and the manual rollback are in
[home docs](../apps/home.md#deploy). The order covers one run only: the old
revision serves during the apply, and a blocked apply holds the app back. So an
app change that needs new infrastructure works with the old infrastructure too
(add the resource first, use it after), preferably as a separate infrastructure
pull request merged first ([home docs](../apps/home.md#deploy), "Ordering an app
change that needs infrastructure").

**No human approval; the plan is the guard.** The `production` environment has
no required reviewer (#241): a change on `main` was already reviewed and passed
`ci`, so a click on every apply only added a wait. The environment stays, only
`main` may deploy to it, it holds the apply App's key, and the apply identity
accepts only its `environment` claim from `refs/heads/main` (see
[GitHub Actions identity](github-actions-identity.md)). Instead of a person,
`terragrunt-ci.sh` sets a `destroys` output when any planned unit's summary has
a non-zero `to destroy` (a replacement counts there too). Then the `apply` job
does not run, and the `report` job opens or updates the issue "Deploy blocked:
the plan destroys or replaces resources" (`deploy-blocked-issue.sh`, in the
shape of the intent form, with the units and the plan log) and fails the run, so
GitHub notifies the owner. Because the run failed, the next push plans those
units again and stays blocked until either a pull request removes the destroy,
or the owner runs Deploy by hand with `allow_destroy` ticked (Actions tab, or
`gh workflow run deploy.yml --ref main -f allow_destroy=true`). That manual run
plans every unit: read its `plan` job, since `allow_destroy` lets every destroy
in that plan through. The next run that applies, or has nothing to apply, closes
the issue. Limits: the guard reads the `plan` job's plan, and the `apply` job
plans again before it applies (a saved plan is not used). So the guard holds
only while the apply sees the same inputs as the plan job. Two cases break that.
A resource changed outside code in the minutes between the two jobs can turn an
update into a replacement, and once it has applied nothing reports it (state
then matches the code again). And a unit that reads another unit's outputs (a
`dependency` block) is planned with the old outputs, so if an upstream change
alters them, the downstream replacement appears only in the apply and applies.
Today no unit has a `dependency` block (units order themselves with
`dependencies` and take shared values from `env.hcl`), so only the first case
applies; adding a `dependency` block whose outputs can change needs a guard in
the apply itself first (AGENTS.md, "Dependency mocks").

**Project checks.** The CI unit
`europe-west4/projects/matabar-prod/project-checks` has no resources, only a
`check` block: it lists the project's enabled APIs through the Service Usage API
(`data "http"` with the plan identity's token, which is sensitive and redacted
in plan output; `serviceusage.services.list` comes from `planRunReader`) and
compares them with `project_bootstrap_services` plus `project_services` in
`env.hcl`. A difference, in either direction, is a
`Check block assertion failed` warning that names the extra and the missing APIs
(an HTTP error status, such as a 403, fails it too; a network error fails the
plan). `terragrunt-ci.sh` counts a failed check as a change, so the daily drift
plan opens the drift issue and a Deploy run starts its `apply` job (which skips
this unit). **The unit is never applied** (an `exclude` on `apply`): an apply
would store the data sources, including the applying identity's access token, in
remote state, which the plan identity can read. Never apply it by hand either,
not even with `infra:tg` (a single-unit apply ignores the `exclude`): that would
store the owner's token there. A failing check names the differing APIs in the
plan, which lands in public pull-request comments and the drift issue; that is
not secret. Fix the project or the list, never the check. The unit lists
`project` and `github-wif` in `dependencies` for ordering only. Its remote state
was seeded once by hand with `init` (2026-12-03), before the plan identity could
create a new unit's state (see [State Backend](state-backend.md)).

A daily plan, also available from the Actions tab, plans every CI-managed unit.
Drift opens or updates an issue titled `Drift detected in matabar` (one open
issue at most, found by `find-open-issue.sh`; label `infra`) and closes it when
the next clean plan runs. The body has the sections of the change request
(intent) form (`.github/ISSUE_TEMPLATE/intent.yml`), so a drift finding is
triaged like any other intent (see
[AGENTS.md](../../AGENTS.md#planning--strategy)): **Problem** lists each
drifting unit with its `Plan:` summary or failed check, **Proposed outcome** is
a clean full plan, **Affected users and systems** lists the units,
**Constraints** points to the no-console rule and the `project-checks` rule, and
**Open questions** asks, per unit, whether to bring the live change into code or
revert it by applying the code. The plan log follows in a collapsed block, cut
at 55000 bytes (the full log is the run's `terragrunt-plan` artifact).
`render-drift-issue.sh` renders it from `plan.txt` in the unprivileged `issue`
job; it reads the units from the same log lines `terragrunt-ci.sh` counts as
changes, and falls back to "see the plan log" if Terragrunt's log format stops
matching. Closing the issue as not planned dismisses only that run: the next
drift plan opens a new issue while the drift lasts. Dependabot proposes weekly
updates for GitHub Actions (labels `dependencies`, `ci`) and the pinned
providers (labels `dependencies`, `infra`). One `directories` glob covers every
module under `infra/modules/*/*`, so a new module needs no config change, and
provider bumps across modules arrive as one grouped pull request. Dependabot
only applies labels that already exist; the GitHub unit manages them
(`issue_labels`, see [GitHub repositories](github-repositories.md)).
`CODEOWNERS` requests review from `@matabar`.

## Nx in credentialed jobs

`terragrunt-run.yml` (plan and apply) runs Nx with cloud credentials. These
rules are mandatory for it and for any other job that would run Nx with cloud
credentials or a GitHub App token (the `ci-workflow` skill walks them). The
site's deploy job holds credentials but runs no Nx; its rules are in
[home docs](../apps/home.md#deploy).

1. No Nx in jobs that run untrusted code: fork pull requests get no credentials
   (the `plan` job condition in `pr-checks.yml` stays).
2. A credentialed job runs only `nx run <project>:<target>`; never
   `nx affected`, `show`, `graph` or `import`, and no `nrwl/nx-set-shas`
   (`dev-shell-nx` input `set_shas: "false"`; Deploy's base revision comes from
   `nrwl/nx-set-shas` in its own `base` job, which has no cloud credentials and
   runs no Nx). Unit selection stays Terragrunt's Git filter; the "is infra
   affected" gate stays in the unprivileged `changes` job.
3. `bun install --frozen-lockfile --ignore-scripts` (inside `dev-shell-nx`) runs
   before authentication; nothing installs or updates Nx afterwards. The
   provider mirror is filled in its own step,
   `bun --bun nx run infra:provider-mirror`, also before authentication; nothing
   is downloaded after it but what `init` fetches from the registries, each
   provider pinned with its hashes in the lock files
   ([GitHub repositories](github-repositories.md#installing-the-forks-provider)).
4. Authentication comes last: Google auth and the App token run after the
   install and the provider mirror, right before the single
   `nx run infra:<mode>` step.
5. No Nx side state: `NX_NO_CLOUD=true`, `NX_DAEMON=false`,
   `NX_LOAD_DOT_ENV_FILES=false`, `--skip-nx-cache`, `--loadDotEnvFiles=false`,
   no cache restore step other than the dev shell's environment file, which
   `dev-shell-nx` restores before authentication, only from entries saved on
   `main`, and parses as data
   ([CI dev shell](../development/nx-and-checks.md#ci-dev-shell)). `nx.json` has
   no `plugins`, `tasksRunnerOptions`, `nxCloudId`, `nxCloudAccessToken`,
   `nxCloudUrl`, `nxCloudEncryptionKey`, `extends`, `cacheDirectory` or `sync`
   (`check-nx-config.sh` enforces it in a step of `dev-shell-nx`, before Nx is
   installed, in every job that runs Nx, this one included; in pull requests it
   fails `changes`, so the credentialed `plan` never starts).
6. Permissions stay `contents: read`, `id-token: write`; the step gets no token
   beyond the GitHub App token: the plan App for plan (its key a `github-plan`
   environment secret, so only `main` reads it; pull request plans get no GitHub
   token), the apply App, whose key is a `production` environment secret, for
   apply ([Outside code](outside-code.md), "GitHub Apps"). No personal access
   token, and no job token left in the Nix configuration
   (`nix-drop-access-token.sh`).
7. Apply runs only on `main` (push or manual dispatch), in the `production`
   environment, from the code that merged, and only when the plan job's plan
   destroys and replaces nothing, unless a manual run sets `allow_destroy` (see
   "No human approval; the plan is the guard" above). Never add a step that
   applies without that guard.
8. The workflow step is `bun --bun nx run infra:<mode>` plus `env`; logic lives
   in the target and `terragrunt-ci.sh`. The one other Nx step,
   `bun --bun nx run infra:provider-mirror` before authentication (rule 3), is
   likewise only a target call. No Nx cache is shared between jobs (`.nx/` stays
   on the runner). Never connect Nx Cloud (`neverConnectToCloud` in `nx.json`).
