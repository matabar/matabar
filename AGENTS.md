# AGENTS.md

## Start here

The day-one essentials. Where a line names a section below, that section holds
the full rule; if they ever disagree, that section wins.

**Commands** (run from the repository root unless noted; the targets of each
project and the rest of the commands are in
`docs/development/nx-and-checks.md`):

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
  OpenTofu, Terragrunt, TFLint, Trivy, lychee, ShellCheck, shfmt,
  markdownlint-cli2 and curl on the `PATH` (the Nix dev shell, which is
  required; CI loads the same shell and decides) after
  `bun install --frozen-lockfile --ignore-scripts`. `bun run check` and
  `bun run check:all` (root `package.json` scripts) are the short forms of the
  two commands.
- `bun --bun nx run <project>:<target>`: one check target (for example
  `home:test`); it runs from the repository root with the tools on the `PATH`.
- `bun --bun nx run infra:fmt-fix` (`--files=a,b` for some files): format HCL
  and Terraform in place.
- Never `npx`, `bunx`, `npm exec`, `pnpm` or the `nx` bin: always
  `bun --bun nx`.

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
  locally and why, and links the green `image` job, or for `tflint` the green
  `checks` job, of the pull request's `ci` run for the exact head instead. No CA
  is added to the Dockerfile or the published image, and neither target is
  weakened or skipped in CI; CI stays the arbiter. The exception covers `image`
  and `tflint` only.
- When a check or test fails, fix the code, not the test: never weaken, skip or
  delete a test, check or rule to make it pass. Change a test only when the
  intended behaviour changed, and say so in the plan.
- Docs are part of done: the `docs/` page of each project you touched (and its
  short README if the link changed), and this file when a rule changes
  (Documentation).
- Then review and merge: once `ci` is green on the head, start the `verifier`
  subagent (re-runs the checks in the Verification section and compares) and the
  `reviewer` subagent (reviews by `REVIEW.md`) at the same time on that head;
  fix both reports' findings in one commit, and run both again on every new
  head. Merge only with the reviewer's `approve` and the verifier's `matches` on
  the exact head and `ci` green on it: turn on auto-merge (squash, pinned to
  that head, never `--admin`), or, in a session without GitHub's GraphQL API,
  merge by hand with the same pin. The author never reviews its own work
  (Workflow & Git, "Review and merge flow").

**Things agents get wrong** (each seen in this repo, in work or in review; a
mistake made twice is added here in the same pull request that fixes it):

- A gated command was run through Remote Control and a session took the gate to
  have approved it (#509, #525): its prompt was answered from the Remote Control
  side while the owner saw none (#524). The hook now refuses gated commands
  under Remote Control and in the desktop app; the owner runs them from a
  terminal. Do not start a Remote Control session for a gated command; if one
  ran without a refusal, report "it ran" as a possible gate gap and ask the
  owner whether a prompt was shown (`docs/infrastructure/approval-gate.md`,
  "Approval route", "Under Remote Control").
- A `--project` flag held in an unquoted shell variable was dropped by zsh, and
  changing `gcloud` commands ran against the wrong project: write
  `--project=<id>` literally on every changing command.
- Resources were made in the console or with one-off commands: every resource is
  an OpenTofu unit, and what exists is adopted with an `import` block
  (Infrastructure, "Infrastructure as code, one exception").
- Work started on `main` in the main checkout: work on a branch named by the
  convention (`<type>/<description>`, for example `feature/add-login-page`),
  from `main` or from the pull request it stacks on (Workflow & Git,
  "Branching").
- Sessions ended their turn "waiting for CI": watch the checks to the end, fix
  failures, and finish the task in the same turn.
- A stale Terragrunt-generated file in `.terragrunt-cache` broke a plan: delete
  the unit's `.terragrunt-cache` and run again; never edit generated files
  there.
- A gitignored `.terraform.lock.hcl` copy in a unit directory pinned old
  providers and broke `init` after a provider change (#234, #489): the module's
  lock is the only lock; keep `copy_terraform_lock_file = false` in
  `infra/root.hcl` and let `infra:remove-unit-locks` delete old copies, never
  delete lock files by hand in a documented step.
- Bucket IAM bindings were applied before new custom roles had propagated
  (#121): make a binding on a new custom role wait for it (`time_sleep` on the
  role ids, as in `infra/modules/gcp/github-wif`); do not just re-apply until it
  passes.
- Reading `dependency.*.outputs` from a bootstrap-tier unit: take shared values
  from `infra/live/prod/env.hcl` (Infrastructure, "Bootstrap outputs").
- A file path passed unquoted to a shell target allowed command injection
  (#146): pass only validated plain paths to `nx:run-commands` targets.
- A new wrapper for the approval gate (`nix`, `xargs` and the like) was taught
  by parsing its usual forms and missed bypasses in review: parse its options as
  its own getopt does and test each form
  (`docs/infrastructure/approval-gate.md`, "Lessons").
- Docs and comments said to run `infra:tg` "from `infra/`" or "from this
  directory" (#405): run it from the repository root like every Nx target; only
  its `--working-dir` path is relative to `infra/`.
- A unit built a path to a gitignored file from `get_repo_root()`, and Deploy
  failed (#462): Git-filtered runs execute units in a temporary worktree of
  `HEAD` that has no gitignored files, so take such a path from an environment
  variable that `terragrunt-ci.sh` sets to the checkout, as the provider mirror
  does (`docs/infrastructure/github-repositories.md`).
- `gh pr view`, `gh pr checks` and `gh issue` fail with GraphQL 403 in Claude
  Code sessions, so a subagent or session that reads a pull request with them
  stops early: read the pull request and its head through REST,
  `gh api -X GET repos/matabar/matabar/pulls/<n>` (the reviewer's step 2, #181,
  and the verifier, #211).

## Every task

These rules apply to any change, whatever the project: where files live, which
files are never read or committed, and what stays out of a public repository.

- **Secrets**: Never commit or read Terraform state, `*.tfvars`, `.env` files,
  keys or credential JSON; there is no VM and no SSH key in this repo. The
  `permissions.deny` rules in `.claude/settings.json` and the `protect-files`
  hook enforce the list for Claude Code's file tools only, so do not reach those
  files through scripts or `grep -r` either. Keep service-account keys outside
  the repository tree. The patterns and how they are anchored are in
  `docs/development/ai-agents.md` ("Secret files").
- **Public repository**: `matabar/matabar` is public. Never commit personal data
  either: email addresses, home or office IPs, or anything identifying beyond
  the GitHub login. Commit with the GitHub noreply address. Pull request
  attribution names only the GitHub login, as `_Requested by **@<login>**_`,
  with the HTML comment kept before it; a personal name in a pull request body
  or commit message is a finding. The reviewer applies this (`REVIEW.md`,
  "Before you start").
- **Repository Layout**: The root holds only repo-wide files (`.github/`,
  `AGENTS.md`, `CLAUDE.md`, `REVIEW.md`, `docs/`, `CODEOWNERS`, `flake.nix`,
  `flake.lock`, `.envrc`, `lefthook.yml`, `package.json`, `bun.lock`, `nx.json`,
  `tsconfig.common.json`, `eslint.config.mjs`, `.prettierrc.json`,
  `.prettierignore`, `.gitignore`, `.dockerignore`, `.env.example`,
  `.editorconfig`, `.shellcheckrc` and `.markdownlint-cli2.jsonc` (Style guides;
  nested ones sit under `.github/` and `.claude/agents/`), `project.json` (the
  root `repo` project, which owns every file no other project owns and holds the
  repo-wide checks; `nx.includedScripts: []` in the root `package.json` keeps
  the `check` scripts from becoming its targets, so Nx never runs Nx), and the
  Nx agent files below, plus repository-owned skills under `.agents/skills/`
  (read by Claude Code through the `.claude/skills` symlink), subagents under
  `.claude/agents/` and Claude Code hook scripts under `.claude/hooks/`, see
  Agent tooling). Deployables live under `apps/<name>` (today `apps/home`).
  Infrastructure lives under `infra/` (`root.hcl`, `live/`, `modules/`,
  `.tflint.hcl`, `trivy.yaml`, `provider-mirror.sha256`). Shared code goes under
  `packages/<name>` when a second app needs it (none today: the shadcn
  components moved into `apps/home`, #300). Bun workspaces (`apps/*`,
  `packages/*` in the root `package.json`) resolve it; `tsconfig.common.json`
  and `eslint.config.mjs` at the root are the shared TypeScript and ESLint
  configuration for every JavaScript project. Every project has a `project.json`
  with tags (`type:app|package|infra|repo`, `scope:<name>`) and check targets. A
  new project adds a directory and a `project.json`; nothing existing moves (see
  `docs/development/adding-a-project.md`). Boundaries between tags are enforced
  by the `@nx/enforce-module-boundaries` ESLint rule in the root
  `eslint.config.mjs` (`@nx/eslint-plugin`, pinned in `bun.lock`; it needs no
  `nx.json` plugin), so the existing `lint` targets and the `checks` job fail on
  a violation: `type:app` may depend on `type:package`; `type:package` only on
  `type:package`; `type:infra` and `type:repo` on none. The rule covers JS/TS
  imports only (the licensed Conformance plugin is not used). Inside a project,
  import its own files relatively, never through its package name. Terragrunt
  runs from `infra/`, and `get_repo_root()` paths carry the `infra/` prefix.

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
- **Plan first**: Before coding, write the plan in the pull request template's
  four sections (below). A change that needs more than one pull request lists
  them in Order of work, one branch each, stacked (Workflow & Git, "Stack
  dependent work"). Commits are atomic and follow Conventional Commits, and
  documentation updates are part of each step.
- **The plan lives in the pull request body**: The pull request template
  (`.github/pull_request_template.md`) holds the `Closes #<n>` link to the
  intent issue, the plan in four sections (Files that change, Order of work,
  Risks, Proof), and a Verification section with the literal output of the local
  checks that were run (see Local checks). The plan is detailed enough that
  someone who never saw the conversation could carry it out. When the
  implementation departs from it, update the plan in the pull request body in
  the same pull request, so the body always matches the diff. No `plan.md` files
  are committed.
- **Abstraction**: A plan states architectural decisions and workflow. It holds
  no code; the diff holds it.

## Code Style & Conventions

- **Tooling**: Use `opentofu` and `terragrunt`.
- **Formatting**: `bun --bun nx run infra:fmt-fix` (the `format-hcl` and
  pre-commit hooks already run it); never `terragrunt hclfmt` directly.
- **Naming**: kebab-case for resources, underscores for variables.
- **Local checks**: Run the check commands under "Start here" before pushing,
  inside the dev shell; if a tool came from elsewhere (unsupported), state its
  version in the Verification section. Every check, and every other task on the
  repo's own files (plan, apply, formatting, manual Terragrunt, bootstrap), is
  an Nx target in its project's `project.json`, the only definition of the
  command: run it through Nx, not the underlying tool, change it there, and keep
  the workflow a thin caller. The targets of each project are in the table in
  `docs/development/nx-and-checks.md`; the few tasks that stay outside Nx, and
  why, are in its "Outside Nx" list, where a new one is added.
- **Style guides**: The repository follows the
  [Google style guides](https://google.github.io/styleguide/) that apply to its
  files (shell, Markdown, TypeScript, CSS), each enforced by a tool from the dev
  shell or `bun.lock`: run `repo:fmt-fix` (or `<project>:fmt-fix`) and `lint`,
  and the tools report the rest. What no tool checks is still followed and
  reviewed. In every shell script: a header comment saying what the script does,
  a comment on every function naming its globals, arguments and outputs, `local`
  variables in functions, constants `readonly` at the top, a `main` function
  called last (`main "$@"`) when there is another function,
  `shopt -s inherit_errexit` after `set -e`, and a reason on the same line as
  every `# shellcheck disable=SC<n>`. A Markdown line made long by inline code
  carries a `<!-- markdownlint-disable-next-line MD013 -->` comment before it.
  Which rules each tool enforces and which guide rules are not adopted are in
  `docs/development/contributing.md` ("Style"); read it when a style check fails
  or you change a style config.
- **Documentation**:
  - Maintain `docs/index.md` and `AGENTS.md` in sync with all changes.
  - The guides live under `docs/`, grouped by audience (`docs/index.md` lists
    them): `getting-started/`, `development/`, `infrastructure/` (one page per
    topic of the infra stack), `apps/<name>.md` and `packages/<name>.md`. Each
    project keeps a short README (`infra/README.md`, `apps/home/README.md`, one
    per new `apps/<name>` or `packages/<name>`) that only links to its `docs/`
    page; project-specific docs, runbooks and commands go in `docs/`, never in
    the README. Each fact has one home: link to it, do not copy it. The
    repository has no README at the root, under `.github/` or under `docs/`,
    because GitHub would show it on the owner's profile (#427; the `repo:lint`
    guard fails on one). `docs/index.md` is the overview and stays a short map:
    what the repo is, the layout, a summary of the contribution workflow, and
    links to the guides. Update the page of the project you change.
  - `docs/` is also served at `matabar.online/docs` by `apps/home` (Fumadocs;
    `docs/apps/home.md`, "Docs"): each page starts with its `#` title and no
    frontmatter, links are relative to the file as GitHub reads them, and
    `docs/meta.json` orders the top level of the sidebar.

## Infrastructure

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
- **State Backend**: All units use the GCS backend
  (`matabar-online-prod-tfstate`, `state_bucket` in `env.hcl`, in
  `europe-west4`) defined in `infra/root.hcl`. It replaced the `europe-west3`
  bucket, retired by #253 (`docs/infrastructure/state-backend.md`, "Moving to
  europe-west4").
- **Bootstrap Tier**: `projects/matabar-prod/project`, `bootstrap/tfstate` and
  `bootstrap/github-wif` intentionally override `remote_state` to a **local**
  backend. Do NOT remove these overrides. Their `backup_state` `after_hook`
  copies the local state to `bootstrap-backup/` in the state bucket after every
  `apply`, `destroy` and `import`; keep it. The project and the state bucket
  must exist before GCS-backed state is usable, and CI must not rewrite its own
  Workload Identity trust.
- **Apply Order**: The bootstrap units come first, in this order: project,
  tfstate, github-wif (local state, applied by the owner). Every other unit uses
  GCS state, takes its order from its `dependencies` block (add one where a unit
  needs another), and is applied by the Deploy workflow after merge, except
  `github/terraform-provider-github` (GCS state, owner-applied with `infra:tg`:
  an App token cannot fork into a personal account). It and `github-wif` are
  excluded from CI `plan` and `apply`. The owner applies the bootstrap tier
  locally (`bun --bun nx run infra:bootstrap-apply`, or `infra:tg` for one
  unit); never from a cloud agent. Details: `docs/infrastructure/bootstrap.md`,
  and for the fork `docs/infrastructure/github-repositories.md` ("The provider
  fork").
- **Approval gate**: An agent never applies, destroys, imports or changes state,
  cloud settings or GitHub settings on its own. Locally those commands go
  through the owner's explicit approval: the `approval-gate.ts` Claude Code hook
  (Agent tooling) asks the owner in Claude Code's permission prompt before it
  runs one, and refuses it where no prompt can be shown or the prompt may be
  answered without the owner seeing it (Remote Control, the desktop app, #524):
  gated commands are run from a terminal. The gated set, the behaviour per
  permission mode, the known bypasses and the approval route are in
  `docs/infrastructure/approval-gate.md` ("Approval gate"); change the set there
  and in the hook in the same pull request. Read-only commands (`plan`,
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
- **Provider mirror**: the GitHub repository unit installs the fork's provider
  (`matabar/github`) only from the filesystem mirror that
  `bun --bun nx run infra:provider-mirror` fills from the SHA-256 pins in
  `infra/provider-mirror.sha256`, with its hashes in the module's lock file; in
  CI the mirror is filled before authentication. A bump is a pull request that
  shows `gh attestation verify` for each new zip
  (`docs/infrastructure/github-repositories.md`, "Installing the fork's
  provider").
- **Monorepo**: `matabar/matabar` holds infrastructure (`infra/`) and the site
  (`apps/home/`, a Next.js app on Bun; its image goes to Cloud Run).
  `matabar.online` and `www` (which redirects to the apex) are served only by
  that Cloud Run service through domain mappings in `europe-west4`. The retired
  `personal-infra` and `matabar.online` repositories are not recreated, and
  their resource addresses are never reused.
- **Live Layout**: Every GCP unit lives under
  `infra/live/prod/gcp/europe-west4/` (`projects/matabar-prod/` and
  `bootstrap/`), the one region (#253; Cloud Run domain mappings are not offered
  in `europe-west3`), with its `region.hcl`; `provider.hcl` defaults to
  `europe-west4`. A unit's state key is its path, so moving a unit moves its
  state (`docs/infrastructure/state-backend.md`). Nothing goes under another
  region's directory. Cloud Run units list the bootstrap units in `dependencies`
  and take the runtime and deploy service account addresses from `env.hcl`.
  OpenTofu owns the Cloud Run service and ignores its image; the deploy workflow
  owns the running image.

## CI

Before changing anything under `.github/` (a workflow, job, step, composite
action or CI script), load the `ci-workflow` skill
(`.agents/skills/ci-workflow/SKILL.md`): it lists the pages that hold the full
rules, which are `docs/development/nx-and-checks.md` (pull request checks,
"Workflow rules"), `docs/infrastructure/plan-deploy-drift.md` (unit selection,
Deploy, "Nx in credentialed jobs") and `docs/apps/home.md` ("Deploy", "Roll
back"). Read them only for such a change. These invariants hold for every task,
because a change elsewhere can break them too:

- **Required check**: `ci` is the only required status check of the
  `protect-main` ruleset; never add a job name to its `required_checks`. A new
  job goes in the `needs` of `ci`.
- **No inline logic**: custom code lives in `.github/scripts/` or a local
  action, never in a multi-line `run`, inline `actions/github-script` code or a
  shell `||` fallback in a step.
- **Pinned actions**: workflows configure published actions, each pinned to a
  full commit SHA with a version comment.
- **Nx in credentialed jobs**: where Nx runs in a job that holds cloud
  credentials (`terragrunt-run.yml`), it runs only as
  `bun --bun nx run <project>:<target>`, after the install and with
  authentication last; never `nx affected`, `show` or `graph`, and never Nx
  Cloud.
- **Tools**: one dev shell (`flake.nix`, pinned by `flake.lock`) defines every
  tool, locally and in CI, and Nx runs on Bun (`bun --bun nx`), never Node. If a
  job uses a tool, it loads the dev shell (`.github/actions/dev-shell`, or
  `dev-shell-nx`, which calls it); only bash, git and coreutils come from the
  runner (`docs/development/nx-and-checks.md`, "Tools").
- **Deploy order**: on a push to `main`, Deploy applies the infrastructure and
  then calls `deploy-home.yml` for the site; only that file's job authenticates
  as the deploy identity. An app change that needs new infrastructure works with
  the old infrastructure too, preferably after a separate infrastructure pull
  request (`docs/apps/home.md`, "Deploy").
- **CI skill**: the `ci-workflow` skill is an advisory checklist that points to
  the pages above and never restates them; if they disagree, the pages win.
  Change a rule in its page, not in the skill, and update the skill in the same
  pull request when a page or section it names moves. The `ci` jobs (including
  the `nx.json` check in `changes`) and review stay the backstop. Agents that do
  not load Claude Code skills read it as a plain checklist.

## Workflow & Git

- **Branching**:
  - **Branch names**: [Conventional Branch](https://conventionalbranch.org/)
    1.1.0, exactly: `<type>/<description>`. The type is one of `feature`,
    `bugfix`, `hotfix`, `release` or `chore`; the short aliases `feat/` and
    `fix/` are rejected. The spec's optional AI agent source prefixes (`ai/`,
    `claude/`, `codex/`, `copilot/`, `cursor/`) are never used here, by the
    owner's decision: agents, including Claude Code cloud sessions, push
    spec-named branches (`feature/<name>`, `bugfix/<name>` and so on), and the
    check rejects the prefixes. The description uses only lowercase letters,
    digits, hyphens and dots; hyphens and dots never appear consecutively, and
    it neither starts nor ends with one. Include the ticket or issue number when
    there is one, in lowercase (`feature/issue-123-new-login`); `release/`
    branches carry the version (`release/v1.2.0`). Keep names short. The spec's
    trunk names (`master`, `develop`) are not used, and `main` is never a work
    branch. Only Dependabot uses `dependabot/...`, because it names its own
    branches that way and cannot be configured otherwise; the check lets them
    pass only when Dependabot is the author (the local `pre-push` hook passes
    them without an author check, so agents can push fixes onto them). An open
    pull request on a name that breaks the rule is moved to a valid name before
    its next push (`git branch -m <name>`, push, open a new pull request, close
    the old one).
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
    on what would merge. Merge with `git merge --no-edit origin/main` and keep
    Git's own subject (`Merge remote-tracking branch 'origin/main' into ...`),
    which the `commit-msg` hook lets through; never write the subject by hand
    (`merge: ...` is not a Conventional Commits type, so the hook rejects it and
    the fix would need a force-push).
  - **Review and merge flow**: implement, push, and wait for `ci` on the head.
    Once `ci` is green, start the checked-in `verifier` subagent (it re-runs the
    checks named in the Verification section and reports whether the real output
    matches; it never fixes) and the checked-in `reviewer` subagent (it reads
    the issue, the body, the whole diff and `REVIEW.md` and returns the
    `REVIEW.md` verdict; it never edits) in parallel on that head: neither uses
    the other's result, so neither waits for the other. If `ci` is red, fix it
    first; a review of a red head cannot approve. Wait for both reports, then
    fix every finding of the round (the verifier's mismatches and all of the
    reviewer's in-scope findings, nits included) in a single commit, so each
    round costs one push, one `ci` run and one pair of runs; push it and run
    both again on the new head once `ci` is green there. Every new commit,
    including a merge from `main` or a conflict fix, runs both again; a report
    on an older head never counts. Merge only when, on the exact same head, the
    reviewer returned `approve`, the verifier returned `matches` and `ci` is
    green. Then turn on auto-merge pinned to that head instead of merging by
    hand: `gh pr merge <n> --auto --squash --match-head-commit <approved-sha>`.
    GitHub then squash-merges once `ci` is green and the branch is up to date
    with `main` (`protect-main` requires both). If GitHub refuses auto-merge
    because the pull request can already merge (clean status), it is
    squash-merged at once with the same `--match-head-commit` pin. Never
    `--admin`. A push by someone with write access does not turn auto-merge off,
    so before any new commit on the branch (a fix, a merge from `main`, GitHub's
    "Update branch") turn it off with `gh pr merge <n> --disable-auto`, then run
    the verifier and the reviewer on the new head and turn it on again only on a
    new `approve` and `matches`. Arming and disarming exist only in GitHub's
    GraphQL API (`enablePullRequestAutoMerge`, `disablePullRequestAutoMerge`,
    which `gh pr merge` calls); the REST API has no call for either, and its
    merge endpoint merges at once. A session that cannot reach GraphQL (Claude
    Code cloud sessions) does not arm auto-merge, because it could not disarm it
    before a later push: it squash-merges by hand with the head pin (REST `PUT`
    on the pull request's `merge` with `sha` set to the approved SHA) only once
    `ci` is green on that head. A pull request that falls behind `main` waits
    until it is updated this way. The merge queue is not used because GitHub
    offers it only to organization-owned repositories (#224). Use these
    subagents, not an ad hoc reviewer brief (`docs/development/ai-agents.md`,
    "Subagents"). A session that cannot load them gives a fresh general subagent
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
    `conventions` job in `pr-checks.yml` (part of `ci`, never skipped) fails a
    pull request whose branch name breaks the convention above, and checks the
    pull request title (Commits below); `.github/scripts/check-branch-name.sh`
    holds the rule (the one regular expression, used by the `conventions` job
    and the `pre-push` hook), and `dependabot/` branches pass only when
    Dependabot is the author (the local hook's `--local` mode has no author and
    passes them). Local hooks give early feedback: Lefthook (pinned in
    `bun.lock`, configured in `lefthook.yml`) refuses commits on `main`, formats
    staged HCL and Terraform files, checks each commit message (`commit-msg`,
    Commits below) and checks the branch name before a push (`pre-push`);
    install it once per clone with `bun --bun lefthook install`
    (`bun install --ignore-scripts` skips the install step Lefthook would
    otherwise run itself). All changes must be merged via pull requests or
    internal branch merges following a successful plan and validation.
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
    `conventions` job runs it on the pull request title after
    `amannn/action-semantic-pull-request`, except on Dependabot's titles. The
    types and scopes are the `types` and `scopes` inputs of the `conventions`
    job in `.github/workflows/pr-checks.yml`, the one list; the script reads
    them from there. Whether the body explains the why is left to review
    (`REVIEW.md`).
- **Commit scopes**: One stable scope per project, so history stays greppable as
  projects are added. Scope is optional, but if present it must be one of:
  - `infra`: everything under `infra/` (units, modules, state, DNS, GitHub
    settings).
  - `home`: `apps/home`.
  - `ci`: `.github/workflows`, `.github/actions`, `.github/scripts`.
  - `deps`: dependency and tool-version bumps (`dependabot.yml`, `flake.lock`).
  - `repo`: repo-wide files (`AGENTS.md`, `CODEOWNERS`, `flake.nix`, `.envrc`,
    `lefthook.yml`, `.gitignore`, `project.json`, `.editorconfig`,
    `.shellcheckrc`, `.markdownlint-cli2.jsonc`, `.github/ISSUE_TEMPLATE`,
    `.github/pull_request_template.md`).
  - A new `apps/<name>` or `packages/<name>` uses its directory name as scope.
    Do not use sub-areas such as `github`, `dns`, or `hooks`; put those in the
    description.
  - Enforced on the **pull request title** by the `conventions` job in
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
  - Path pattern: `.claude/worktrees/<branch-name>/` (gitignored), e.g.
    `.claude/worktrees/feature/dns-zone`, not `pr1-dns-zone`.

## Agent tooling

The setup of Claude Code here (the Nx plugin, the `permissions` and `hooks`
blocks of `.claude/settings.json`, the skills and the subagents) is described in
[`docs/development/ai-agents.md`](docs/development/ai-agents.md). Read that page
before you change `.claude/settings.json`, `.claude/hooks/`, `.claude/agents/`,
`.agents/skills/` or the Nx agent files, or when a hook or a permission prompt
blocks you and you need to know why. The rules every task needs:

- **Claude Code only**: Refresh the Nx agent files only with
  `bun --bun nx configure-ai-agents --agents claude --no-interactive` (check
  with `--check`), never without `--agents claude`, and commit no files for
  other agents. The Nx skills under `.agents/skills` are a frozen snapshot: do
  not restore the ones #265 removed.
- **Generated files**: Do not hand-edit `.agents/skills/nx-workspace/`,
  `.agents/skills/link-workspace-packages/` or the block between the
  `nx configuration` markers in `AGENTS.md` and `CLAUDE.md` (the `protect-files`
  hook refuses it). `CLAUDE.md` holds only the `@AGENTS.md` import. Keep the
  hand-written `permissions` and `hooks` blocks of `.claude/settings.json` when
  refreshing.
- **Permissions**: Allow only exact read-only or check commands; never allow
  something that installs, applies, deploys, pushes, merges or changes cloud or
  GitHub state, and never a wildcard `nx run` or `git`. Secret files are denied
  (Secrets).
- **Hooks**: Each is a Bun script under `.claude/hooks/`, started through
  `.github/scripts/dev-shell.sh`, never Node. A new hook, or a change to a hook
  or a permission, updates `docs/development/ai-agents.md` in the same pull
  request; a change to the approval gate also updates
  `docs/infrastructure/approval-gate.md` and its tests
  (`bun test ./.claude/hooks/approval-gate.test.ts`).
- **Skills and subagents**: Repository skills go under
  `.agents/skills/<name>/SKILL.md` (`.claude/skills` is a symlink to it; never
  replace the link) and subagents under `.claude/agents/<name>.md` (`reviewer`,
  `verifier`); they point to the rules instead of copying them.
- **Node exception**: the only Node use is GitHub's own runtime for JavaScript
  actions (`actions/checkout`, `google-github-actions/auth` and so on), which
  this repo cannot replace.

In the generated block below, "the workspace's package manager" means
`bun --bun nx`; never `pnpm`, `npm exec`, `npx` or `bunx`.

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
