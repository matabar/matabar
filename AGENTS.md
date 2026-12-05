# AGENTS.md

## Start here

The day-one essentials. Where a line names a section below, that section holds
the full rule; if they ever disagree, that section wins.

**Commands** (run from the repository root unless noted; details in Code Style &
Conventions, "Local checks", and `docs/development/nx-and-checks.md`):

- Setup, once per clone: `nix develop` (or direnv with nix-direnv, which loads
  `.envrc`) puts every pinned tool on the `PATH`; then
  `bun install --frozen-lockfile --ignore-scripts` installs the lockfile
  dependencies and `bun --bun lefthook install` installs the Git hooks.
  <!-- markdownlint-disable-next-line MD013 -->
- `bun --bun nx affected -t fmt validate tflint trivy lint typecheck test build image`:
  the pull request checks on the projects your change affects.
  <!-- markdownlint-disable-next-line MD013 -->
  `bun --bun nx run-many -t fmt validate tflint trivy lint typecheck test build image`:
  every check on every project. Run them from the repository root with bun,
  OpenTofu, Terragrunt, TFLint, Trivy, lychee, ShellCheck, shfmt and
  markdownlint-cli2 on the `PATH` (the Nix dev shell, which is required; CI
  loads the same shell and decides) after
  `bun install --frozen-lockfile --ignore-scripts`. `bun run check` and
  `bun run check:all` (root `package.json` scripts) are the short forms of the
  two commands.
- `bun --bun nx run <project>:<target>`: one check target (for example
  `home:test`); it runs from the repository root with the tools on the `PATH`.
- `bun --bun nx run infra:fmt-fix` (`--files=a,b` for some files): format HCL
  and Terraform in place.
- Never `npx`, `bunx` or the `nx` bin: always `bun --bun nx`.

**Verifying your work** (definition of done):

- A task is done only when the Nx check targets pass locally with the tools on
  the `PATH` (the two commands under Commands, or `bun run check` and
  `bun run check:all`) and the literal output of the Nx command is pasted in the
  Verification section of the pull request template (Planning & Strategy, "The
  plan lives in the pull request body"), with the versions of any local tool
  that differs from `flake.lock` (CI installs from it and stays the arbiter),
  and the `ci` check is green.
- **Cloud-session exception for `home:image` and `infra:tflint`**: a Claude Code
  cloud session without Docker, or behind the outbound TLS-re-signing proxy
  (where the Dockerfile's `bun install` fails with `SELF_SIGNED_CERT_IN_CHAIN`),
  cannot run `home:image`; behind the same proxy, `tflint --init` cannot
  download the `google` ruleset plugin from the GitHub API (403), so
  `infra:tflint` fails before linting (#251). It runs every other target
  locally, states in the Verification section which of the two was not run
  locally and why, and links the green `image` or `tflint` job of the pull
  request's `ci` run for the exact head instead. No CA is added to the
  Dockerfile or the published image, and neither target is weakened or skipped
  in CI; CI stays the arbiter. The exception covers `image` and `tflint` only.
- When a check or test fails, fix the code, not the test: never weaken, skip or
  delete a test, check or rule to make it pass. Change a test only when the
  intended behaviour changed, and say so in the plan.
- Docs are part of done: the `docs/` page of each project you touched (and its
  short README if the link changed), and this file when a rule changes
  (Documentation).
- Then review and merge, in this order: the `verifier` subagent re-runs the
  checks in the Verification section and compares; the `reviewer` subagent
  reviews by `REVIEW.md`; on `approve` of the exact head, turn on auto-merge
  (squash, pinned to that head, never `--admin`) and GitHub merges once `ci` is
  green on an up-to-date branch; a session without GitHub's GraphQL API merges
  by hand with the same pin once `ci` is green. The author never reviews its own
  work (Workflow & Git, "Review and merge flow").

**Things agents get wrong** (each seen in this repo, in work or in review; a
mistake made twice is added here in the same pull request that fixes it):

- A `--project` flag held in an unquoted shell variable was dropped by zsh, and
  changing `gcloud` commands ran against the wrong project: write
  `--project=<id>` literally on every changing command.
- Resources were made in the console or with one-off commands: every resource is
  an OpenTofu unit, and what exists is adopted with an `import` block
  (Infrastructure Conventions, "Infrastructure as code, one exception").
- Work started on `main` in the main checkout: work on a branch named by the
  convention (`<type>/<description>`, for example `feature/add-login-page`),
  from `main` or from the pull request it stacks on (Workflow & Git,
  "Branching").
- Sessions ended their turn "waiting for CI": watch the checks to the end, fix
  failures, and finish the task in the same turn.
- A stale Terragrunt-generated file in `.terragrunt-cache` broke a plan: delete
  the unit's `.terragrunt-cache` and run again; never edit generated files
  there.
- Bucket IAM bindings were applied before new custom roles had propagated
  (#121): make a binding on a new custom role wait for it (`time_sleep` on the
  role ids, as in `infra/modules/gcp/github-wif`); do not just re-apply until it
  passes.
- Reading `dependency.*.outputs` from a bootstrap-tier unit: take shared values
  from `infra/live/prod/env.hcl` (Infrastructure Conventions, "Bootstrap
  outputs").
- A file path passed unquoted to a shell target allowed command injection
  (#146): pass only validated plain paths to `nx:run-commands` targets.
- A new wrapper (`nix`, `nix-shell`, `direnv`) was taught to the approval gate
  by parsing its usual forms, and five review rounds of #158 found bypasses: for
  a wrapper with many forms, check every command it could run plus a
  tool-and-verb backstop, and test flags after the installable, expressions and
  package-name aliases. #199 missed xargs option forms twice (a bare
  `--replace`, then `-rI{}`, `-i%` and `--repl=`): parse a wrapper's options as
  its own getopt does (grouped short options, attached and optional values,
  long-option prefixes) and test each form.

## Core Principles

- **Agent-First**: This file is the primary source of truth for AI agent
  behavior in this repo.
- **Strict Compliance**: All instructions here are mandatory.

## Planning & Strategy

- **Intent lives in GitHub issues**: The GitHub issue is the source of truth for
  the intent of a change. A new change request is opened with the
  `Change request (intent)` issue form (`.github/ISSUE_TEMPLATE/intent.yml`),
  whose sections are Problem, Proposed outcome, Affected users and systems,
  Constraints and Open questions. The owner records the decision on the issue:
  accepted with a comment, rejected by closing it as not planned. Every
  non-trivial pull request links the issue it implements with `Closes #<n>` in
  its body, or with `Part of #<n>` when the issue spans several pull requests
  (the last one closes it), so the issue links to the change and the change to
  the issue. The daily drift plan (`.github/workflows/drift.yml`) opens its
  issue in the same shape: `.github/scripts/render-drift-issue.sh` renders the
  form's sections, with the drifting units and the plan log as evidence, so a
  drift finding is triaged like any other intent (fix now, schedule, or
  dismiss). No `intent.md` (or `spec.md`) files are committed.
- **Phased Planning**: Every non-trivial task MUST start with a phased
  implementation plan.
- **Structure**: Plans must be broken down into Chapters/Phases, each
  specifying:
  - Dedicated feature branches.
  - Atomic commits (following Conventional Commits).
  - Documentation updates per step.
- **The plan lives in the pull request body**: The pull request template
  (`.github/pull_request_template.md`) holds the `Closes #<n>` link to the
  intent issue, the plan in four sections (Files that change, Order of work,
  Risks, Proof), and a Verification section with the literal output of the local
  checks that were run (see Local checks). The plan is detailed enough that
  someone who never saw the conversation could carry it out. When the
  implementation departs from it, update the plan in the pull request body in
  the same pull request, so the body always matches the diff. No `plan.md` files
  are committed.
- **Abstraction**: Plans should focus on architectural decisions and workflow,
  AVOIDING literal code snippets to prevent redundancy and keep plans focused on
  intent.

## Code Style & Conventions

- **Tooling**: Use `opentofu` and `terragrunt`.
- **Formatting**: `bun --bun nx run infra:fmt-fix` (the `format-hcl` and
  pre-commit hooks already run it); never `terragrunt hclfmt` directly.
- **Naming**: kebab-case for resources, underscores for variables.
- **Local checks**: Run <!-- markdownlint-disable-next-line MD013 -->
  `bun --bun nx affected -t fmt validate tflint trivy lint typecheck test build image`
  (affected projects) or <!-- markdownlint-disable-next-line MD013 -->
  `bun --bun nx run-many -t fmt validate tflint trivy lint typecheck test build image`
  (every project) from the repository root before pushing, with the dev shell's
  tools on the `PATH` (`nix develop` or direnv; Nix is required); both pass
  `-t <targets>` and no project list, so every project with a target is covered.
  `bun run check` and `bun run check:all` (root `package.json` scripts) run the
  same two commands. Inside the dev shell the tools match `flake.lock`; if a
  tool came from elsewhere (unsupported), state its version in the Verification
  section. CI, which installs from `flake.lock`, stays the arbiter. The checks
  are Nx targets declared in each project's `project.json` (`infra`: `fmt`,
  `validate`, `tflint`, `trivy`; `home`: `lint`, `typecheck`, `test`, `build`,
  `image`, advisory `links-external`; `ui`: `lint`, `typecheck`, `test`; `auth`:
  `lint`, `typecheck`, `test`; `repo`, the root project for repo-wide files:
  `fmt` (shfmt, Prettier) and `lint` (ShellCheck, markdownlint-cli2) on every
  tracked shell script or Markdown file, and the `docs/` sidebar JSON). So is
  every other task that works on the repo's own files: `infra:plan`,
  `infra:apply`, `infra:fmt-fix`, `repo:fmt-fix` (shfmt in place), `infra:tg`
  (manual Terragrunt, refuses `CI=true`), `infra:bootstrap-plan` and
  `infra:bootstrap-apply` (the bootstrap units in apply order, local only,
  refuse `CI=true`). These targets are the only definition of the commands:
  change them there and keep the workflow a thin caller. **What stays outside
  Nx** (the complete list): published actions (including `plan-comment`, the
  drift issue steps, `title`, `ci`); install and bootstrap of the toolchain
  (`cachix/install-nix-action`, `nicknovitski/nix-develop`, `bun install`, the
  `setup-nx` composite), since Nx is installed by it; the glue scripts
  `nx-affected-projects.sh`, `find-open-issue.sh`, `render-drift-issue.sh` and
  `deploy-blocked-issue.sh` (they write workflow outputs, call `gh`, or render
  the drift issue body in the `issue` job of `drift.yml` and the blocked deploy
  issue in the `report` job of `deploy.yml`, neither of which installs Nx); the
  glue script `delete-leftover-branches.sh` (the `cleanup` job of
  `branch-cleanup.yml`, which deletes leftover branches with the job token and
  installs no Nx, see `docs/development/branch-cleanup.md`); the glue script
  `nix-drop-access-token.sh` (it removes the job token that
  `cachix/install-nix-action` writes into the Nix configuration, once the dev
  shell is realised, and fails if the configuration is missing); the `nx.json`
  config check `check-nx-config.sh` (it guards Nx's own configuration, so it
  must not run Nx); the Lefthook hooks (`lefthook.yml`: in `pre-commit` the
  refuse-commits-on-`main` guard and `format-staged.sh`, which skips unsafe
  paths and then calls `infra:fmt-fix`; in `commit-msg`
  `check-commit-message.sh`; in `pre-push` `check-branch-name.sh`; hook glue);
  the convention scripts `check-branch-name.sh` (also the `branch` job) and
  `check-commit-message.sh` (also the `title` job; plain bash, so they run
  before any install); the hook launcher `dev-shell.sh` (it runs the pre-commit
  formatter and the Claude Code hooks with the dev shell's tools when they start
  outside it, through `nix develop`, so it must not run Nx itself); and the
  Claude Code hook scripts under `.claude/hooks/` (agent glue that must answer
  in milliseconds; the formatting hook still formats through `infra:fmt-fix`).
  `flake.lock` is the place for tool versions (see Tools); Nx and the JavaScript
  dependencies are pinned by the root `bun.lock` (installed with
  `bun install --frozen-lockfile --ignore-scripts`). Run tasks through Nx on Bun
  (`bun --bun nx run`, `run-many`, `affected`), not the underlying tool.
- **Style guides**: The repository follows the
  [Google style guides](https://google.github.io/styleguide/) that apply to its
  files, each enforced by a tool from the dev shell or `bun.lock`, never by
  hand. Shell (`*.sh`): the
  [Shell Style Guide](https://google.github.io/styleguide/shellguide.html),
  checked by `repo:lint` (ShellCheck, with the optional checks in
  `.shellcheckrc` that match the guide: `[[ ]]`, braced `"${var}"`, no masked
  return values, and no `set -e` silently disabled in a function called as a
  condition or inside `$(...)`, SC2310 and SC2311) and `repo:fmt` (shfmt, with
  the guide's layout in `.editorconfig`: two-space indent, indented `case`
  branches, `|` and `&&` at the start of a continued line, a space after
  redirections); `repo:fmt-fix` formats in place. What no tool checks is still
  followed and reviewed: a header comment saying what the script does, a comment
  on every function naming its globals, arguments and outputs, `local` variables
  in functions, constants (fixed values) `readonly` at the top, and a `main`
  function called last (`main "$@"`) in any script that has another function. A
  script with `set -e` also sets `shopt -s inherit_errexit` so a failure inside
  `$(...)` stops it (a script that Git hooks run, possibly on a bash older than
  4.4, tolerates the option missing). A `# shellcheck disable=SC<n>` directive
  carries its reason on the same line. Markdown (hand-written `*.md`, not the
  generated Nx skills under `.agents/skills` or the Nx block of `CLAUDE.md` and
  `AGENTS.md`): the
  [Markdown Style Guide](https://google.github.io/styleguide/docguide/style.html),
  checked by `repo:lint` (markdownlint-cli2, rules in
  `.markdownlint-cli2.jsonc`) and `repo:fmt` (Prettier with the 80-column wrap
  in `.prettierrc.json`); `repo:fmt-fix` formats in place. Prettier writes `-`
  bullets with the text one space after the marker, so the guide's `*` with
  four-column text is not adopted, and the explicit `<a id>` anchor before each
  heading is not adopted either (headings keep their generated anchors). A line
  made long by inline code carries a
  `<!-- markdownlint-disable-next-line MD013 -->` comment before it. Nested
  `.markdownlint-cli2.jsonc` files under `.github/` and `.claude/agents/` turn
  off the first-line-heading rule (MD041) for the title-less pull request
  template and the front-matter agent files. TypeScript and CSS follow their
  guides in the `home`, `ui` and `auth` projects, checked by their Prettier and
  ESLint targets.
- **Documentation**:
  - Maintain `README.md` and `AGENTS.md` in sync with all changes.
  - The guides live under `docs/`, grouped by audience (`docs/index.md` lists
    them): `getting-started/`, `development/`, `infrastructure/` (one page per
    topic of the infra stack), `apps/<name>.md` and `packages/<name>.md`. Each
    project keeps a short README (`infra/README.md`, `apps/home/README.md`, one
    per new `apps/<name>` or `packages/<name>`) that only links to its `docs/`
    page; project-specific docs, runbooks and commands go in `docs/`, never in
    the README. Each fact has one home: link to it, do not copy it. The root
    `README.md` stays a short map: what the repo is, the layout, a summary of
    the contribution workflow, and links into `docs/`. Update the page of the
    project you change.
  - `docs/` is also served at `matabar.online/docs` by `apps/home` (Fumadocs;
    `docs/apps/home.md`, "Docs"): each page starts with its `#` title and no
    frontmatter, links are relative to the file as GitHub reads them, and
    `docs/meta.json` orders the top level of the sidebar.
  - Plan documentation updates as first-class citizens in every task.

## Infrastructure Conventions

- **Infrastructure as code, one exception**: Every cloud resource and setting is
  managed by OpenTofu, and nothing is made or changed in the Google Cloud
  console. The single exception is the Google Auth Platform configuration
  (branding, audience including publishing status and test users, data access
  scopes) and one Web OAuth client, which no Google API or provider resource can
  create; they are made once in the console. Nothing else may be created or
  changed in the console. The list, the reasons and the evidence are in
  `docs/infrastructure/console-exception.md` ("The one console exception").
  Everything else outside OpenTofu (one-time facts and what no API or provider
  can manage, each with the owner's decision) is listed in
  `docs/infrastructure/outside-code.md` ("Outside code"); keep that list
  current. Items that cannot be code change only by their documented steps;
  everything else is brought into code (with an `import` block where something
  exists), never fixed by hand.
- **Unit skill**: `.agents/skills/terragrunt-unit/SKILL.md` is a checklist for
  adding or changing a Terragrunt unit or module. It points to the rules in this
  section and in the pages under `docs/infrastructure/` and never restates them.
  If the skill and these files disagree, the files win. Change a rule here or
  there, not in the skill; update the skill only when a section it names moves
  or is renamed, in the same pull request. It is advisory; `validate`, `tflint`,
  `trivy` and review stay the backstop. Agents that do not load Claude Code
  skills read it as a plain checklist.
- **Cloud Providers**: GCP under `infra/live/prod/gcp/`. The provider block is
  generated via `provider.hcl`.
- **State Backend**: All units use the GCS backend (`matabar-prod-tfstate`)
  defined in `infra/root.hcl`. The state is moving to `next_state_bucket` in
  `europe-west4` (#253, `docs/infrastructure/state-backend.md`, "Moving to
  europe-west4"); until the switch, no CI unit's remote state is there, and only
  the new bucket's own unit backs its local state up into it.
- **Bootstrap Tier**: `projects/matabar-prod/project`, `bootstrap/tfstate` (one
  unit per state bucket while the state moves: `europe-west3` and
  `europe-west4`), and `bootstrap/github-wif` intentionally override
  `remote_state` to a **local** backend. Do NOT remove these overrides. Their
  `backup_state` `after_hook` copies the local state to `bootstrap-backup/` in
  the state bucket (the `europe-west4` tfstate unit: its own bucket, until the
  switch of #253) after every `apply`, `destroy` and `import`; keep it. The
  project and the state bucket must exist before GCS-backed state is usable, and
  CI must not rewrite its own Workload Identity trust.
- **Apply Order**: The bootstrap units come first, in this order: project,
  tfstate buckets, github-wif (local state, applied by the owner). Every other
  unit uses GCS state, takes its order from its `dependencies` block (add one
  where a unit needs another), and is applied by the Deploy workflow after
  merge. `github-wif` is excluded from CI `plan` and `apply`. The owner applies
  the bootstrap tier locally (`bun --bun nx run infra:bootstrap-apply`, or
  `infra:tg` for one unit); never from a cloud agent. Details:
  `docs/infrastructure/bootstrap.md`.
- **Approval gate**: An agent never applies, destroys, imports or changes state,
  cloud settings or GitHub settings on its own. Locally those commands go
  through the owner's explicit approval: the `approval-gate.ts` Claude Code hook
  (Nx Agent Support) asks the owner in Claude Code's permission prompt before it
  runs one, and refuses it where no prompt can be shown. The gated set, the
  behaviour per permission mode, the known bypasses and the approval route are
  in `docs/infrastructure/approval-gate.md` ("Approval gate"); change the set
  there and in the hook in the same pull request. Read-only commands (`plan`,
  `validate`, `output`, `describe`, `list`, `view`, GET requests) are never
  gated, and neither is `gh pr merge` (unless `--admin`). One write passes
  without a prompt: the reviewer subagent's issue filing, a plain `gh api` POST
  to this repository's issues endpoint with only title and body fields, which
  the hook allows itself only inside the `reviewer` subagent (#232; the exact
  shape is on the page). The gate is a guardrail for honest mistakes, not a
  sandbox. CI has no human approval (#241): what merged after review applies,
  and Deploy refuses a plan that destroys or replaces anything unless the owner
  runs it with `allow_destroy` (`docs/infrastructure/plan-deploy-drift.md`).
- **Workload Identity providers**: `bootstrap/github-wif` has one pool provider
  per CI identity (`github-plan`, `github-apply`, `github-deploy`). Each service
  account is bound to a mapped attribute (plan `attribute.repository`, apply
  `attribute.environment`, deploy `attribute.job_workflow_ref`; the module's
  comments say which provider may map which), never to `google.subject`. A
  mapped `google.subject` must stay under Google's 127-byte limit: `github-plan`
  maps a run-based subject because a branch-push `sub` in GitHub's immutable
  format grows with the branch name (#152); see
  `docs/infrastructure/github-actions-identity.md`, "GitHub Actions identity".
- **Dependency mocks**: Every `dependency` block that feeds `inputs` must define
  `mock_outputs` for each referenced output and
  `mock_outputs_allowed_terraform_commands = ["init", "validate", "plan"]`.
  Mocks are never used on `apply`. Today no unit has a `dependency` block.
  Deploy's destroy guard reads the `plan` job's plan, which sees a dependency's
  outputs as they were before the apply, so a new `dependency` block whose
  outputs can change in the same run first needs a destroy check inside the
  apply itself (`docs/infrastructure/plan-deploy-drift.md`, "No human approval;
  the plan is the guard").
- **Bootstrap outputs**: Never read `dependency.*.outputs` from a local-backend
  (bootstrap-tier) unit. Their state exists only on the owner's machine, so CI
  and `validate -backend=false` cannot read it. Take shared values (project id,
  state bucket) from `infra/live/prod/env.hcl` and use a `dependencies` block
  for ordering.
- **Monorepo**: `matabar/matabar` holds infrastructure (`infra/`) and the site
  (`apps/home/`, a Next.js app on Bun; its image goes to Cloud Run).
  `matabar.online` and `www` (which redirects to the apex) are served by that
  Cloud Run service through domain mappings in `europe-west4`; there is no other
  host (the former static hosting and the `home.matabar.online` preview address
  were retired in phase 2 of #64). The former `personal-infra` and
  `matabar.online` repositories are retired; do not recreate them. Their
  resources were forgotten from the GitHub unit's state (`removed` blocks, since
  dropped); never reuse those addresses.
- **Repository Layout**: The root holds only repo-wide files (`.github/`,
  `AGENTS.md`, `CLAUDE.md`, `README.md`, `REVIEW.md`, `docs/`, `CODEOWNERS`,
  `flake.nix`, `flake.lock`, `.envrc`, `lefthook.yml`, `package.json`,
  `bun.lock`, `nx.json`, `tsconfig.common.json`, `eslint.config.mjs`,
  `.prettierrc.json`, `.prettierignore`, `.gitignore`, `.dockerignore`,
  `.env.example`, `.editorconfig`, `.shellcheckrc` and
  `.markdownlint-cli2.jsonc` (Style guides; nested ones sit under `.github/` and
  `.claude/agents/`), `project.json` (the root `repo` project, which owns every
  file no other project owns and holds the repo-wide checks;
  `nx.includedScripts: []` in the root `package.json` keeps the `check` scripts
  from becoming its targets, so Nx never runs Nx), and the Nx agent files below,
  plus repository-owned skills under `.agents/skills/` (read by Claude Code
  through the `.claude/skills` symlink), subagents under `.claude/agents/` and
  Claude Code hook scripts under `.claude/hooks/`, see Nx Agent Support).
  Deployables live under `apps/<name>` (today `apps/home`). Infrastructure lives
  under `infra/` (`root.hcl`, `live/`, `modules/`, `.tflint.hcl`, `trivy.yaml`).
  Shared code goes under `packages/<name>` (today `packages/ui`, shadcn
  components, imported as `@workspace/ui`, and `packages/auth`, session cookie
  verification, imported as `@workspace/auth`). Bun workspaces (`apps/*`,
  `packages/*` in the root `package.json`) resolve it; `tsconfig.common.json`
  and `eslint.config.mjs` at the root are the shared TypeScript and ESLint
  configuration for every JavaScript project. Every project has a `project.json`
  with tags (`type:app|package|infra|repo`, `scope:<name>`) and check targets. A
  new project adds a directory and a `project.json`; nothing existing moves (see
  `docs/development/adding-a-project.md`). Boundaries between tags are enforced
  by the `@nx/enforce-module-boundaries` ESLint rule in the root
  `eslint.config.mjs` (`@nx/eslint-plugin`, pinned in `bun.lock`; it needs no
  `nx.json` plugin), so the existing `lint` targets and the `lint` job fail on a
  violation: `type:app` may depend on `type:package`; `type:package` only on
  `type:package`; `type:infra` and `type:repo` on none. The rule covers JS/TS
  imports only (the licensed Conformance plugin is not used). Inside a project,
  import its own files relatively, never through its package name. Terragrunt
  runs from `infra/`, and `get_repo_root()` paths carry the `infra/` prefix.
- **Live Layout**: Units live under `infra/live/prod/gcp/europe-west3/`
  (`projects/matabar-prod/` and `bootstrap/`) and, for Cloud Run (Cloud Run
  domain mappings are not offered in `europe-west3`), under
  `infra/live/prod/gcp/europe-west4/projects/matabar-prod/` with its own
  `region.hcl`. The state bucket that replaces the `europe-west3` one is the
  bootstrap unit `infra/live/prod/gcp/europe-west4/bootstrap/tfstate` (#253).
  Nothing under `europe-west3/` moves until the switch pull request of #253.
  Cloud Run units list the bootstrap units in `dependencies` and take the
  runtime and deploy service account addresses from `env.hcl`. OpenTofu owns the
  Cloud Run service and ignores its image; the deploy workflow owns the running
  image.
- **Unit selection**: Terragrunt's native Git filter picks the units to plan and
  apply, set as `TG_FILTER=...[<base>...HEAD]` in
  `.github/workflows/terragrunt-run.yml` (pull request base SHA; on `main`, the
  commit of the last successful Deploy run, found by the unprivileged `base` job
  of `deploy.yml`, never `github.event.before`, so a cancelled, failed or
  rejected run's units are not lost (#239); empty for the daily drift plan,
  manual Deploy runs and a push with no earlier successful run, which cover
  every unit). Never reintroduce hand-written selection logic or mix a Git
  filter with path filters (that can run a unit twice). Never pass
  `--filter-allow-destroy`: removed units are excluded, and destroying one is a
  manual decision. Tooling, `flake.nix` or `flake.lock` changes select no unit;
  `validate` covers them and the daily drift plan is the full-plan safety net.
  Units skip themselves in CI with an `exclude` block keyed on an environment
  variable (`CI` for bootstrap units, `GITHUB_TOKEN` for the GitHub unit), on
  `plan` and `apply` only, so `validate` covers every unit.
  `.github/scripts/terragrunt-ci.sh` only sets the `changes` and `destroys`
  outputs and renders `plan.md`; keep it that small. It runs through
  `nx run infra:plan|apply`, which first runs `require-workload-identity.sh`.
- **PR Checks**: `.github/workflows/pr-checks.yml` starts with a `changes` job
  that runs `nx show projects --affected` (script `nx-affected-projects.sh`) and
  outputs the affected projects as JSON; other jobs use it in `if:`. Affected
  detection is Nx's: a project is affected by files under its root and by its
  `inputs` (shared named inputs in `nx.json`: `flake.nix` and `flake.lock`, CI
  config under `.github/`, `nx.json`; `home` also takes `package.json`, the
  shared TypeScript and ESLint configuration and `docs/` (served at `/docs`);
  any lockfile change affects every project; the root `repo` project owns the
  files outside the other projects, such as `.github/`, `.claude/` and the root
  docs, and also takes every `*.sh` as input). The `title` job checks the pull
  request title (see Commits); the `branch` job checks the branch name (see
  Branching). Each check is its own job (`fmt`, `validate`, `tflint`, `trivy`,
  `lint`, `typecheck`, `test`, `build`, `image`, `links`) running
  `nx affected -t <target>`. Base: the merge base with the pull request's
  target. The workflow runs on `pull_request` only, never on branch pushes (they
  would repeat the run on the same commit); an `edited` event that changes
  neither title nor base branch (a body edit) uses its own concurrency group, so
  it never cancels a run that checks a commit; a title or base change cancels
  and replaces the run like a new commit. `plan` needs only `changes` and
  `nx-config`, so it runs beside the other checks; a failing check still fails
  `ci`. Project jobs skip when unaffected. Every job must be listed in the
  `needs` of the final `ci` job, and in its `allowed-skips` if it may skip;
  `changes`, `branch` and `nx-config` must run, so they are not in
  `allowed-skips`. `ci` always runs and fails on any failed or cancelled job, or
  on a skipped job that is not allowed to skip. The `links` job is advisory only
  (external links, checked on the prerendered HTML after a build). The `image`
  job builds the `apps/home` container and fails if the `oven/bun` tag in the
  Dockerfile differs from the dev shell's Bun, if it does not serve the page, if
  the page lacks a security header, if the `/__/auth/` helper gets them, if
  `security.txt` lacks its `Contact` or `Expires`, if a `/docs` page is not
  served, if `/api/search` finds nothing, or if it holds a real Node (a `node`
  that is not the symlink to Bun). `ci` is the only required status check of the
  `protect-main` ruleset (`required_checks`); never add individual job names
  there. Only `plan-comment` may write to the PR; fork PRs get no cloud
  credentials (the `plan` job condition stays). The `nx-config` job runs
  `check-nx-config.sh` and is part of `ci`.
- **Nx in credentialed jobs**: `terragrunt-run.yml` (plan and apply) runs Nx
  with cloud credentials. These rules are mandatory:
  1. No Nx in jobs that run untrusted code: fork PRs get no credentials.
  2. A credentialed job runs only `nx run <project>:<target>`; never
     `nx affected`, `show`, `graph` or `import`, and no `nrwl/nx-set-shas`
     (`setup-nx` input `set_shas: "false"`; Deploy's base revision comes from
     `nrwl/nx-set-shas` in its own `base` job, which has no cloud credentials
     and runs no Nx). Unit selection stays Terragrunt's Git filter; the "is
     infra affected" gate stays in the unprivileged `changes` job.
  3. `bun install --frozen-lockfile --ignore-scripts` (inside `setup-nx`) runs
     before authentication; nothing installs or updates Nx afterwards.
  4. Authentication comes last: Google auth and the App token run after the
     install and right before the single `nx run` step.
  5. No Nx side state: `NX_NO_CLOUD=true`, `NX_DAEMON=false`,
     `NX_LOAD_DOT_ENV_FILES=false`, `--skip-nx-cache`,
     `--loadDotEnvFiles=false`, no cache restore step. `nx.json` has no
     `plugins`, `tasksRunnerOptions`, `nxCloudId`, `nxCloudAccessToken`,
     `nxCloudUrl`, `nxCloudEncryptionKey`, `extends`, `cacheDirectory` or `sync`
     (the `nx-config` job enforces it, and the credentialed `plan` job needs
     it).
  6. Permissions stay `contents: read`, `id-token: write`; the step gets no
     token beyond the GitHub App token: the plan App for plan (its key a
     `github-plan` environment secret, so only `main` reads it; pull request
     plans get no GitHub token), the apply App, whose key is a `production`
     environment secret, for apply (`docs/infrastructure/outside-code.md`,
     "GitHub Apps"). No personal access token.
  7. Apply runs only on `main` (push or manual dispatch), in the `production`
     environment, from the code that merged, and only when the plan job's plan
     destroys and replaces nothing, unless a manual run sets `allow_destroy`. No
     human approval: never add a step that applies without that guard.
  8. The workflow step is `bun --bun nx run infra:<mode>` plus `env`; logic
     lives in the target and `terragrunt-ci.sh`. No Nx cache is shared between
     jobs (`.nx/` stays on the runner). Never connect Nx Cloud
     (`neverConnectToCloud` in `nx.json`).
- **Secrets**: Never commit `*.tfstate`, `*.tfvars`, `.env`, PEM files, or
  credential JSON. There is no VM and no SSH key in this repo. Agents must not
  read or edit them either: the `permissions.deny` rules in
  `.claude/settings.json` refuse Claude Code's file tools (and the shell file
  commands it recognises, such as `cat`) on `*.tfstate` and `*.tfstate.*`,
  `*.tfvars`, `*.tfvars.json`, `.env`, `.env.local`, `.env.*.local`,
  `.env.development`, `.env.production` and `.env.test` (named one by one so the
  committed `.env.example` stays readable: a `!` negation cannot carve out of a
  `//`-anchored rule), `*.pem`, `*.p12`, `*.key`, `*credentials*.json`,
  `.terraformrc`, `terraform.rc` and `~/.config/gcloud/`, at any depth anywhere
  on disk (the patterns start at the filesystem root, `//**/`, so a session in
  `.claude/worktrees/` is still refused on the main checkout's state). A
  service-account key under its default `<project>-<hash>.json` name is not
  matched: keep keys out of the repository tree. The `protect-files` Claude Code
  hook (Nx Agent Support) also refuses writes to the same list with a reason.
  These rules are best effort, not a sandbox: a script or `grep -r` can still
  reach the files.
- **Public repository**: `matabar/matabar` is public. Never commit personal data
  either: email addresses, home or office IPs, or anything identifying beyond
  the GitHub login. Commit with the GitHub noreply address. Pull request
  attribution names only the GitHub login, as `_Requested by **@<login>**_`,
  with the HTML comment kept before it; a personal name in a pull request body
  or commit message is a finding. The reviewer applies this (`REVIEW.md`,
  "Before you start").

## CI Workflows

- **Use published actions**: Workflows configure existing, well-maintained
  published actions (`with`, `env`). Write custom code only when no suitable
  action exists.
- **No inline logic**: Custom code lives in `.github/scripts/` (or a local
  action under `.github/actions/`), never inline. No workflow step has a
  multi-line `run` block, inline `actions/github-script` code, or shell logic
  such as `||` fallbacks; a step names a script or action and passes inputs.
  Expressions (`||`, `==`) in `env` and `with` are configuration and fine.
- **Application deploy**: `.github/workflows/deploy-home.yml` builds, pushes and
  deploys `apps/home` with published actions only (`google-github-actions/auth`
  and `deploy-cloudrun`, `docker/*`), as the deploy service account over
  Workload Identity Federation. No Nx and no repository code run in that
  credentialed job beyond the Docker build, and the trigger is `push` to `main`
  or `workflow_dispatch`, never `pull_request_target`. The file name is part of
  the identity's trust (`deploy_workflow` in `infra/modules/gcp/github-wif`).
  Rollback is the same workflow: a `workflow_dispatch` with `image_tag` (an
  earlier commit SHA) skips the checkout and build and redeploys that existing
  image; it never pins traffic (`revision_traffic`/`tag_traffic`), so the latest
  revision always takes all traffic and OpenTofu sees no drift (see
  `docs/apps/home.md`, "Roll back").
- **Local actions**: A composite `action.yml` follows the same rule: it calls
  published actions or a script, not inline shell.
- **Adopting an action**: Pin it to a full commit SHA with a version comment
  (Dependabot's `github-actions` entry keeps it current; it scans
  `.github/workflows` and, through the `/.github/actions/*` glob, every local
  composite action, so a new one needs no `dependabot.yml` change), give the job
  minimal permissions, and pass secrets or cloud credentials only to the
  official action for that purpose.
- **Tools**: One dev shell defines every tool (bun, opentofu, terragrunt,
  tflint, trivy, lychee, shellcheck, shfmt, markdownlint-cli2): `flake.nix` at
  the root, with versions pinned by `flake.lock` (nixpkgs-unstable; a version is
  whatever that revision ships; inside the dev shell, local and CI versions are
  identical, and a tool installed outside it is unsupported and may differ in
  any way). Dependabot's `nix` ecosystem bumps `flake.lock`, which moves all
  tools at once. Locally, `nix develop` or direnv (`.envrc` is `use flake`,
  needs nix-direnv) puts them on the `PATH`; Nix is a contributor requirement
  and CI is the arbiter. CI installs upstream Nix with
  `cachix/install-nix-action` and loads the dev shell with
  `nicknovitski/nix-develop` inside `setup-nx`, with no Nix cache anywhere. The
  `oven/bun` tag in `apps/home/Dockerfile` equals the Bun of the dev shell:
  `apps/home/scripts/check-bun-tag.sh`, the first step of `nx run home:image`,
  fails on a difference, and Dependabot ignores `oven/bun` (the `nix` entry
  moves the Bun, the tag follows by hand). `flake.nix` and `flake.lock` are in
  the `default` Nx input, so a change affects every project. Nx comes from the
  root `bun.lock` via `bun install --frozen-lockfile --ignore-scripts`. **Bun,
  not Node**: always run Nx as `bun --bun nx ...` (never `npx`, `bunx` or the
  bin directly): the `#!/usr/bin/env node` shebang would otherwise pick the
  `node` preinstalled on runners and developer machines. `--bun` works from any
  directory (`bunfig.toml` does not) and `BUN_OPTIONS: "--bun"` in
  `pr-checks.yml` is a safety net only. Checks that also run locally are Nx
  targets, so CI and the local checks (the Nx commands under "Start here", or
  `bun run check`) share one definition. The `.github/actions/setup-nx`
  composite installs Nix and the dev shell and Nx and, unless `set_shas` is
  `"false"`, sets the Nx base and head with `nrwl/nx-set-shas`.
- **CI skill**: `.agents/skills/ci-workflow/SKILL.md` is a checklist for adding
  or changing a workflow, job, step, composite action or CI script. It points to
  the rules in this section, in "PR Checks", "Nx in credentialed jobs" and "Unit
  selection" and in the `docs/` pages, and never restates them. If the skill and
  these files disagree, the files win. Change a rule here, not in the skill;
  update the skill only when a section it names moves or is renamed, in the same
  pull request. It is advisory; the `ci` jobs (including `nx-config`) and review
  stay the backstop. Agents that do not load Claude Code skills read it as a
  plain checklist.

## Workflow & Git

- **Branching**:
  - **Branch names**: [Conventional Branch](https://conventionalbranch.org/)
    1.1.0, exactly: `<type>/<description>`. The type is one of `feature` (or
    `feat`), `bugfix` (or `fix`), `hotfix`, `release` or `chore`. The spec's
    optional AI agent source prefixes (`ai/`, `claude/`, `codex/`, `copilot/`,
    `cursor/`) are never used here, by the owner's decision, and the check
    rejects them. The description uses only lowercase letters, digits, hyphens
    and dots; hyphens and dots never appear consecutively, and it neither starts
    nor ends with one. Include the ticket or issue number when there is one, in
    lowercase (`feature/issue-123-new-login`); `release/` branches carry the
    version (`release/v1.2.0`). Keep names short. The spec's trunk names
    (`master`, `develop`) are not used, and `main` is never a work branch.
    Agents name their branches by purpose like everyone else (`feature/<name>`,
    `fix/<name>` and so on): a Claude Code cloud session can push them, so there
    is no `claude/` exception. Only Dependabot uses `dependabot/...`, because it
    names its own branches that way and cannot be configured otherwise; the
    check lets them pass only when Dependabot is the author. An open pull
    request on a name that breaks the rule is moved to a valid name before its
    next push (`git branch -m <name>`, push, open a new pull request, close the
    old one).
  - **One concern per pull request**. Do not mix unrelated changes. A PR must be
    reviewable on its own.
  - **Pull request body**: Fill in the pull request template (plan, issue link,
    verification output); see "The plan lives in the pull request body" under
    Planning & Strategy.
  - **Review**: Every pull request is reviewed against `REVIEW.md` at the root
    (what to check, the findings and their scope, the verdict format), by a
    person or by an agent that did not write the change. The author never
    approves its own work. Change what reviews check there, not in a reviewer's
    brief; the rules for findings and out-of-scope issues are in `REVIEW.md`,
    "Severity" and "What you return".
  - **Update the branch first**: before running the PR checks, the `verifier` or
    the `reviewer`, bring the branch up to date with the latest `main` (merge
    `main` into it, or rebase your own branch), so every check and review runs
    on what would merge.
  - **Review and merge flow**: implement, then run the checked-in `verifier`
    subagent (it re-runs the checks named in the Verification section and
    reports whether the real output matches; it never fixes), then the
    checked-in `reviewer` subagent (it reads the issue, the body, the whole diff
    and `REVIEW.md` and returns the `REVIEW.md` verdict; it never edits). Fix
    the findings and run both again on the new head. On `approve` of the exact
    head, turn on auto-merge instead of merging by hand:
    `gh pr merge <n> --auto --squash --match-head-commit <approved-sha>`. GitHub
    then squash-merges once `ci` is green and the branch is up to date with
    `main` (`protect-main` requires both). If GitHub refuses auto-merge because
    the pull request can already merge (clean status), it is squash-merged at
    once with the same `--match-head-commit` pin. Never `--admin`. A push by
    someone with write access does not turn auto-merge off, so before any new
    commit on the branch (a fix, a merge from `main`, GitHub's "Update branch")
    turn it off with `gh pr merge <n> --disable-auto`, then run the verifier and
    the reviewer on the new head and turn it on again only on a new `approve`.
    Arming and disarming exist only in GitHub's GraphQL API
    (`enablePullRequestAutoMerge`, `disablePullRequestAutoMerge`, which
    `gh pr merge` calls); the REST API has no call for either, and its merge
    endpoint merges at once. A session that cannot reach GraphQL (Claude Code
    cloud sessions) does not arm auto-merge, because it could not disarm it
    before a later push: it squash-merges by hand with the head pin (REST `PUT`
    on the pull request's `merge` with `sha` set to the approved SHA) only once
    `ci` is green on that head. A pull request that falls behind `main` waits
    until it is updated this way. The merge queue is not used because GitHub
    offers it only to organization-owned repositories (#224). Use these
    subagents, not an ad hoc reviewer brief (Nx Agent Support, "Repository-owned
    subagents"). A session that cannot load them gives a fresh general subagent
    the definition text and `REVIEW.md`, and says so in the pull request.
  - **Stack dependent work**. Branch from the previous PR and target that
    branch. Independent work branches from `main`.
  - **Leftover branches**: never delete branches by hand or ask the owner to.
    The `Branch cleanup` workflow deletes them by the rule in
    `docs/development/branch-cleanup.md`; keep a pull request open (a draft is
    enough) for a branch that must outlive a day without a push or commit.
  - **NO DIRECT COMMITS TO MAIN**: Committing directly to the `main` branch is
    strictly forbidden.
  - **Enforcement**: The `protect-main` ruleset requires pull requests. The
    `branch` job in `pr-checks.yml` (part of `ci`, never skipped) fails a pull
    request whose branch name breaks the convention above, and the `title` job
    checks the pull request title (Commits below);
    `.github/scripts/check-branch-name.sh` holds the rule (the one regular
    expression, used by the `branch` job and the `pre-push` hook), and
    `dependabot/` branches pass only when Dependabot is the author. Local hooks
    give early feedback: Lefthook (pinned in `bun.lock`, configured in
    `lefthook.yml`) refuses commits on `main`, formats staged HCL and Terraform
    files, checks each commit message (`commit-msg`, Commits below) and checks
    the branch name before a push (`pre-push`); install it once per clone with
    `bun --bun lefthook install` (`bun install --ignore-scripts` skips the
    install step Lefthook would otherwise run itself). All changes must be
    merged via pull requests or internal branch merges following a successful
    plan and validation.
- **Commits**: Strict **Conventional Commits** for the form and
  [Google's CL description practice](https://google.github.io/eng-practices/review/developer/cl-descriptions.html)
  for the content. Both apply to every commit message and to the pull request
  title, which squash merges make the commit subject on `main`.
  - **First line**: `<type>(<scope>): <description>`, scope optional, `!` before
    the colon for a breaking change; at most 72 characters; the description is a
    short imperative phrase that stands on its own ("add the branch name check",
    not "added", "adds" or "misc fixes"), starts in lowercase and has no final
    period.
  - **Body**: after a blank line, what changed and why, in full sentences: the
    problem, the approach, and anything a reader of `git log` years later needs
    (limits, follow-ups, the issue). A one-line change may skip the body; the
    pull request body holds the plan (Planning & Strategy).
  - **Enforcement**: `.github/scripts/check-commit-message.sh` checks the first
    line (form, types, scopes, length, lowercase, no final period, and a short
    list of non-imperative first words) and, in a commit message, the blank line
    before the body. The Lefthook `commit-msg` hook runs it on every commit
    (Git's own merge, revert and `fixup!`/`squash!`/`amend!` subjects pass); the
    `title` job runs it on the pull request title after
    `amannn/action-semantic-pull-request`, except on Dependabot's titles. The
    types and scopes are the `types` and `scopes` inputs of the `title` job in
    `.github/workflows/pr-checks.yml`, the one list; the script reads them from
    there. Whether the body explains the why is left to review (`REVIEW.md`).
- **Commit scopes**: One stable scope per project, so history stays greppable as
  projects are added. Scope is optional, but if present it must be one of:
  - `infra`: everything under `infra/` (units, modules, state, DNS, GitHub
    settings).
  - `home`: `apps/home`.
  - `ui`: `packages/ui`.
  - `auth`: `packages/auth`.
  - `ci`: `.github/workflows`, `.github/actions`, `.github/scripts`.
  - `deps`: dependency and tool-version bumps (`dependabot.yml`, `flake.lock`).
  - `repo`: repo-wide files (`AGENTS.md`, `README.md`, `CODEOWNERS`,
    `flake.nix`, `.envrc`, `lefthook.yml`, `.gitignore`, `project.json`,
    `.editorconfig`, `.shellcheckrc`, `.markdownlint-cli2.jsonc`,
    `.github/ISSUE_TEMPLATE`, `.github/pull_request_template.md`).
  - A new `apps/<name>` or `packages/<name>` uses its directory name as scope.
    Do not use sub-areas such as `github`, `dns`, or `hooks`; put those in the
    description.
  - Enforced on the **pull request title** by the `title` job in
    `.github/workflows/pr-checks.yml` (`amannn/action-semantic-pull-request`),
    which feeds `ci`. Its `scopes` input must match this list: adding an
    `apps/<name>` or `packages/<name>` project adds its scope there and here, in
    the same PR.
  - **Merge method**: squash only (ruleset and repository settings in `infra/`),
    so the pull request title is the commit subject on `main` and the title
    check covers every commit. Merges happen through auto-merge, or by hand with
    the head pin where GraphQL is unavailable (Review and merge flow). Commit
    messages inside a pull request are checked only by the local `commit-msg`
    hook; CI checks the title.
- **Atomicity**: One logical change per commit.
- **Worktrees**: When creating git worktrees (`/worktree`, split-to-PRs,
  parallel feature work):
  - Use the **git branch name** as the worktree directory name (the slash in
    `<type>/<description>` nests the directory: `feature/dns-zone`).
  - Do **not** prefix with PR numbers (`pr1-`, `pr2-`, etc.).
  - Path pattern: `~/.cursor/worktrees/<WORKTREE_ID>/<branch-name>/` (e.g.
    `feature/dns-zone`, not `pr1-dns-zone`).
  - For multi-repo batches under one `WORKTREE_ID`, keep the branch-name leaf;
    do not insert numeric PR ordinals.

## Nx Agent Support

- **Official setup**: Claude Code is the only AI tool configured in this repo.
  `nx configure-ai-agents` set it up (`.claude/settings.json` enables the `nx`
  plugin from `nrwl/nx-ai-agents-config`, which brings the Nx MCP server), and
  the shared Nx skills it wrote to `.agents/skills` are kept. Nothing for other
  agents is committed: no `.codex/`, `.cursor/`, `.gemini/`, `.opencode/`,
  `opencode.json`, `GEMINI.md` or Copilot files under `.github/`, and
  `.gitignore` lists those paths (with `.github/copilot-instructions.md`) so a
  stray run cannot add them back. Nx has no setting that limits the agents; it
  writes files only when `configure-ai-agents` runs, and in its automatic mode
  it updates only agents that are already configured plus the agent it detects.
  So refresh with
  `bun --bun nx configure-ai-agents --agents claude --no-interactive` and check
  with `bun --bun nx configure-ai-agents --agents claude --check`; never run it
  without `--agents claude`, since the interactive prompt offers every agent. Nx
  writes `.agents/skills` only for Codex, Cursor or Gemini, so the Claude
  refresh leaves it as committed: those skills are a frozen snapshot on purpose,
  kept as the owner asked, and no command refreshes or checks them. Only the
  skills useful here are kept (`nx-workspace` and `link-workspace-packages`);
  #265 removed the rest and gives the reason for each: `monitor-ci`,
  `nx-cloud-api`, `nx-cloud-cache-investigator` and `nx-cloud-ci-failure-review`
  need Nx Cloud (`neverConnectToCloud`); `nx-plugins` and `nx-import` add
  `plugins` to `nx.json`, which `check-nx-config.sh` refuses; `nx-generate`
  needs plugin generators, and projects are added by hand
  (`docs/development/adding-a-project.md`); `nx-run-tasks` repeats Commands with
  `npx`. Do not restore them. **Project permissions**: `.claude/settings.json`
  is no longer only generated content. Its `permissions` block is hand-written:
  `allow` pre-approves the read-only and local-check loop (`bun run check` and
  `bun run check:all`, the two merged `bun --bun nx affected` and `run-many`
  check commands from Commands, the exact `bun --bun nx` check commands for each
  tool group and each project's check targets by name, `nx show`, a few exact
  read-only `git` commands such as `git status` and `git diff` with no
  arguments, the `gh` view, list, diff and checks subcommands, and the reviewer
  subagent's REST reads: `gh api -X GET` on this repository's pull requests,
  issues, issue lists and check runs). `bun run check` and `bun run check:all`
  only run the two Nx commands; they install nothing. `ask` makes those `gh api`
  rules prompt again when the rest of the line sets another method or another
  host, adds a header, or reads a local file into the request (`-F`, `--field`,
  `--input`), because `*` in a Bash rule matches any text. The reviewer's issue
  `POST` has no allow rule: the approval gate allows that exact call itself and
  asks for every other shape (Approval gate under Infrastructure Conventions).
  `deny` is the secret-file list under Secrets. Nothing else that installs, and
  nothing that applies, deploys, pushes, merges or changes cloud or GitHub state
  is allowed: no `infra:plan`, `infra:apply`, `infra:tg`, bootstrap or `fmt-fix`
  target, no wildcard `nx run`, no other `gh api` call, no `gcloud` or
  `git push`, and no `git` wildcard (`git diff`, `log` and `show` take
  `--output=<file>`, and `git diff --no-index` or `git blame --contents` print
  any file, denied ones included). Allow only exact read-only or check commands;
  Claude Code merges the lists with user and managed settings, and a deny
  anywhere wins. Keep the block when refreshing the generated files. `CLAUDE.md`
  holds only the `@AGENTS.md` import, inside the `nx configuration` markers: Nx
  then writes its rules into `AGENTS.md` and leaves `CLAUDE.md` alone, so there
  is one copy. **Node exception**: the only Node use is GitHub's own runtime for
  JavaScript actions (`actions/checkout`, `google-github-actions/auth` and so
  on), which this repo cannot replace. Do not hand-edit the generated files or
  the block between the `nx configuration` markers below (the `protect-files`
  hook refuses such edits).
- **Claude Code hooks**: Deterministic guardrails behind the skills, registered
  in the `hooks` block of `.claude/settings.json` (hand-written, like
  `permissions`; keep it when refreshing the generated files). Each hook is one
  Bun script under `.claude/hooks/<name>.ts` (shared helpers in
  `.claude/hooks/lib.ts`), started through `.github/scripts/dev-shell.sh`, never
  Node and never inline shell in the settings. Hooks are fast and file-scoped,
  use no network (the hook scripts themselves; the `dev-shell.sh` launcher may
  download the dev shell on a cold call), read only their input and the file
  being edited (never a secret file's contents), and fail open: a crash exits 1,
  which Claude Code reports but does not block on, so a broken hook never stops
  legitimate work (the `permissions.deny` rules stay the backstop for secrets).
  The one exception is the approval gate, which fails safe: its settings entry
  has `"onFailure": "block"`, so a crash, a timeout or a missing Bun blocks the
  `Bash` call, and an error in its own analysis blocks a command that mentions a
  gated tool. The settings start each hook as
  `.github/scripts/dev-shell.sh bun <script>`: inside the dev shell
  (`MATABAR_DEV_SHELL`, set by `flake.nix`, also under direnv) it runs the dev
  shell's `bun` directly; outside it, with `nix` on the PATH, it enters
  `nix develop` first (about 0.2 s, about 1 s on the first call after tracked
  files change; Nix with flakes turned off fails there), so a session started
  outside the dev shell needs no global Bun and gets the pinned tools (after a
  fresh clone or a `flake.lock` bump, run `nix develop` once first: building the
  shell can outlast a hook's 10 s timeout, and the approval gate then blocks
  that call); with neither, it falls back to whatever `bun` the PATH has, and
  without one every edit shows a hook error and the hooks are off (the approval
  gate then blocks every `Bash` call). A checkout is recognised by `nx.json`,
  `AGENTS.md` and `infra/root.hcl` together, so other repositories on disk are
  not affected. Today: `protect-files.ts` (`PreToolUse` on `Edit`, `MultiEdit`,
  `Write`, `NotebookEdit`) denies, with a reason, edits to the secret-file list
  under Secrets (anywhere on disk), to the generated Nx skills
  (`.agents/skills/nx-workspace/` and `.agents/skills/link-workspace-packages/`,
  also when reached through the `.claude/skills` symlink) and to the block
  between the `nx configuration` markers in the root `AGENTS.md` and
  `CLAUDE.md`; edits elsewhere in those two files, `.claude/settings.json`, the
  repository-owned skills and every other file pass. `format-hcl.ts`
  (`PostToolUse` on `Edit`, `MultiEdit`, `Write`) formats an edited
  `infra/**/*.tf` or `*.hcl` file through `nx run infra:fmt-fix --files=<file>`
  (from the repository root, with the tools on the `PATH`), so only that file
  changes (a path with characters outside letters, digits, `.`, `_`, `-` and `/`
  is skipped, because the target single-quotes the path for the shell and a
  quote in a name would end that quoting before the target's own refusal runs;
  the pre-commit hook skips such paths for the same reason); a formatting error
  goes back to Claude and never undoes the edit. `approval-gate.ts`
  (`PreToolUse` on `Bash`) parses the command as shell (chains, pipes,
  subshells, `$(...)`, quoting, `env`/`sudo`/`xargs`-style wrappers,
  `bun --bun`, `sh -c`, `eval`; for `nix`, `nix-shell` and `direnv`, whose forms
  are too many to parse, it checks every command the line could run instead and
  asks when the line names a gated tool and a changing verb, see
  `docs/infrastructure/approval-gate.md`) and answers `ask` for a gated command
  (see Approval gate under Infrastructure Conventions), `deny` in
  `bypassPermissions` and `dontAsk` mode, and `allow` in every mode for one
  exact command only, the reviewer's issue filing, checked on the raw line
  before the parse and only inside the `reviewer` subagent; when part of a
  command cannot be parsed or the program is computed, it asks if the command
  mentions a gated tool. Apart from the three repository scripts
  (`terragrunt-bootstrap.sh`, `terragrunt-local.sh`, `terragrunt-ci.sh`) and
  aliases or functions defined in the same line, it does not follow scripts,
  aliases or programs the command runs. The other hooks see only Claude Code's
  file tools: a file written through `Bash` is not checked, and no hook sees
  commands run outside the `Bash` tool (the user's own terminal, MCP tools). A
  hook is not a permission rule: the formatting hook runs the scoped `fmt-fix`
  target even though `permissions.allow` does not list it. A new hook adds a
  script and a `hooks` entry, and is tested by piping sample hook input (one
  allowed and one blocked case at least; the approval gate keeps at least 15 of
  each in `.claude/hooks/approval-gate.test.ts`, run with
  `bun test ./.claude/hooks/approval-gate.test.ts` on every change to it) into
  the script; the `repo` project's `fmt` target formats them with Prettier, and
  nothing else checks them (no `lint` or test target).
- **Repository-owned skills**: Every skill lives under
  `.agents/skills/<name>/SKILL.md`, the shared skills directory that other
  agents read: the repository's own (today `terragrunt-unit` and `ci-workflow`)
  beside the Nx ones. Claude Code reads skills only from `.claude/skills`, so
  `.claude/skills` is a committed symlink to `../.agents/skills` (Claude Code
  loads a project skills symlink that points inside the project) and holds
  nothing else; add a skill under `.agents/skills`, never in place of the link.
  `nx configure-ai-agents` cannot overwrite them: the Claude refresh never
  writes `.agents/skills`, and the Codex, Cursor or Gemini copy (never run here)
  writes only Nx's own skill names, so a repository skill never takes an Nx
  skill's name. Only the two Nx skills are treated as generated (by the
  `protect-files` hook, the Prettier, markdownlint and ESLint ignores and
  review); the repository's own skills are hand-written and checked like any
  other Markdown. A skill points to the rule's source (`AGENTS.md`, a `docs/`
  page) instead of copying it.
- **Repository-owned subagents**: Claude Code subagents for this repository live
  under `.claude/agents/<name>.md` (today `reviewer` and `verifier`). Each has a
  `name`, a `description` that says when to use it, and a `tools` list limited
  to what the job needs: `reviewer` reads the pull request and the repository
  (the read-only `gh` and `git` commands that `permissions.allow` lists, plus
  the REST reads its definition names); `verifier` runs only the check commands
  that `permissions.allow` lists, plus reads. Neither edits, commits, pushes,
  merges, comments on a pull request or changes cloud or GitHub state; the
  reviewer's one write is the out-of-scope issue (a REST `POST` to
  `repos/matabar/matabar/issues`, only for an Out-of-scope finding, as
  `REVIEW.md` and its definition say). `tools` cannot limit Bash to some
  commands, so both keep `Bash` and rely on the project `permissions` (subagents
  inherit them: in default mode anything outside `allow` prompts, and a deny
  wins) and on their instructions, which are the only limit when the parent
  session runs in auto, `acceptEdits` or `bypassPermissions` mode (the subagent
  takes the parent's mode); `Edit`, `Write` and `NotebookEdit` are in
  `disallowedTools`. A session invokes one by name (for example "use the
  reviewer subagent on pull request 151", `@agent-reviewer`, or the Agent tool
  with `subagent_type` set to the name); Claude Code watches `.claude/agents/`
  and picks up a new or changed definition without a restart. They point to
  `REVIEW.md` and this file instead of copying rules; change a rule there, not
  in a definition.
- **Nx Cloud**: The generated skills mention Nx Cloud features. They do not
  apply: this repo never connects to it.

<!-- prettier-ignore-start -->
<!-- markdownlint-disable -->
<!-- nx configuration start-->
<!-- Leave the start & end comments to automatically receive updates. -->

## General Guidelines for working with Nx

- For navigating/exploring the workspace, invoke the `nx-workspace` skill first - it has patterns for querying projects, targets, and dependencies
- When running tasks (for example build, lint, test, e2e, etc.), always prefer running the task through `nx` (i.e. `nx run`, `nx run-many`, `nx affected`) instead of using the underlying tooling directly
- Prefix nx commands with the workspace's package manager (e.g., `pnpm nx build`, `npm exec nx test`) - avoids using globally installed CLI
- You have access to the Nx MCP server and its tools, use them to help the user
- For Nx plugin best practices, check `node_modules/@nx/<plugin>/PLUGIN.md`. Not all plugins have this file - proceed without it if unavailable.
- NEVER guess CLI flags - always check nx_docs or `--help` first when unsure

## Scaffolding & Generators

- For scaffolding tasks (creating apps, libs, project structure, setup), ALWAYS invoke the `nx-generate` skill FIRST before exploring or calling MCP tools

## When to use nx_docs

- USE for: advanced config options, unfamiliar flags, migration guides, plugin configuration, edge cases
- DON'T USE for: basic generator syntax (`nx g @nx/react:app`), standard commands, things you already know
- The `nx-generate` skill handles generator discovery internally - don't call nx_docs just to look up generator syntax


<!-- nx configuration end-->
<!-- markdownlint-enable -->
<!-- prettier-ignore-end -->
