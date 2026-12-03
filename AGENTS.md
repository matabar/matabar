# AGENTS.md

## Core Principles
- **Agent-First**: This file is the primary source of truth for AI agent behavior in this repo.
- **Strict Compliance**: All instructions here are mandatory.

## Planning & Strategy
- **Phased Planning**: Every non-trivial task MUST start with a phased implementation plan.
- **Structure**: Plans must be broken down into Chapters/Phases, each specifying:
    - Dedicated feature branches.
    - Atomic commits (following Conventional Commits).
    - Documentation updates per step.
- **Abstraction**: Plans should focus on architectural decisions and workflow, AVOIDING literal code snippets to prevent redundancy and keep plans focused on intent.

## Code Style & Conventions
- **Tooling**: Use `opentofu` and `terragrunt`.
- **Formatting**: Mandatory `terragrunt hclfmt`.
- **Naming**: kebab-case for resources, underscores for variables.
- **Local checks**: Run `mise run check` (affected projects) or `mise run check:all` before pushing; both call Nx with `-t <targets>` and no project list, so every project with a target is covered (a project with its own tool pins needs its own line in both tasks). The checks are Nx targets declared in each project's `project.json` (`infra`: `fmt`, `validate`, `tflint`, `trivy`; `home`: `lint`, `typecheck`, `test`, `build`, `image`, advisory `links-external`; `ui`: `lint`, `typecheck`; `auth`: `lint`, `typecheck`, `test`). So is every other task that works on the repo's own files: `infra:plan`, `infra:apply`, `infra:fmt-fix`, `infra:tg` (manual Terragrunt, refuses `CI=true`), `infra:bootstrap-plan` and `infra:bootstrap-apply` (the three bootstrap units in apply order, local only, refuse `CI=true`). These targets are the only definition of the commands: change them there and keep the workflow a thin caller. **What stays outside Nx** (the complete list): published actions (including `plan-comment`, the drift issue steps, `title`, `ci`); install and bootstrap of the toolchain (`jdx/mise-action`, `bun install`, `mise run install`, the `setup-nx` composite), since Nx is installed by it; the glue scripts `nx-affected-projects.sh` and `find-open-issue.sh` (they write workflow outputs or call `gh`); the `nx.json` config check `check-nx-config.sh` (it guards Nx's own configuration, so it must not run Nx); and the refuse-commits-on-`main` guard in the mise `pre-commit` task (hook glue; no root project). `.tool-versions` files are the place for tool versions (see Tools); Nx and the JavaScript dependencies are pinned by the root `bun.lock` (installed with `bun install --frozen-lockfile --ignore-scripts`); `mise.toml` holds tasks only. Run tasks through Nx on Bun (`bun --bun nx run`, `run-many`, `affected`), not the underlying tool.
- **Documentation**: 
    - Maintain `README.md` and `AGENTS.md` in sync with all changes.
    - Each project keeps its own README (`infra/README.md`, `apps/home/README.md`, and one per new `apps/<name>` or `packages/<name>`). Project-specific docs, runbooks and commands go there. The root `README.md` stays a short map: what the repo is, the layout, the repo-wide contribution workflow, and links to the project READMEs. Update the README of the project you change.
    - Plan documentation updates as first-class citizens in every task.

## Infrastructure Conventions
- **Infrastructure as code, one exception**: Every cloud resource and setting is managed by OpenTofu, and nothing is made or changed in the Google Cloud console. The single exception is the Google Auth Platform configuration (branding, audience including publishing status and test users, data access scopes) and one Web OAuth client, which no Google API or provider resource can create; they are made once in the console. Nothing else may be created or changed in the console. The list, the reasons and the evidence are in `infra/README.md` ("The one console exception"). Everything else outside OpenTofu (one-time facts and what no API or provider can manage, each with the owner's decision) is listed in `infra/README.md` ("Outside code"); keep that list current. Items that cannot be code change only by their documented steps; everything else is brought into code (with an `import` block where something exists), never fixed by hand.
- **Cloud Providers**: GCP under `infra/live/prod/gcp/`. The provider block is generated via `provider.hcl`.
- **State Backend**: All units use the GCS backend (`matabar-prod-tfstate`) defined in `infra/root.hcl`.
- **Bootstrap Tier**: `projects/matabar-prod/project`, `bootstrap/tfstate`, and `bootstrap/github-wif` intentionally override `remote_state` to a **local** backend. Do NOT remove these overrides. Their `backup_state` `after_hook` copies the local state to `bootstrap-backup/` in the state bucket after every `apply`, `destroy` and `import`; keep it. The project and the state bucket must exist before GCS-backed state is usable, and CI must not rewrite its own Workload Identity trust.
- **Apply Order**: project -> tfstate bucket -> github-wif -> dns/matabar-online and github/repos. The first three are bootstrap-tier (local state). `github-wif` is excluded from CI `plan` and `apply`. DNS and GitHub use the GCS backend and are applied by the Deploy workflow after merge. The owner applies the bootstrap tier locally (`nx run infra:bootstrap-apply`, or `infra:tg` for one unit); never from a cloud agent.
- **Dependency mocks**: Every `dependency` block that feeds `inputs` must define `mock_outputs` for each referenced output and `mock_outputs_allowed_terraform_commands = ["init", "validate", "plan"]`. Mocks are never used on `apply`.
- **Bootstrap outputs**: Never read `dependency.*.outputs` from a local-backend (bootstrap-tier) unit. Their state exists only on the owner's machine, so CI and `validate -backend=false` cannot read it. Take shared values (project id, state bucket) from `infra/live/prod/env.hcl` and use a `dependencies` block for ordering.
- **Monorepo**: `matabar/matabar` holds infrastructure (`infra/`) and the site (`apps/home/`, a Next.js app on Bun; its image goes to Cloud Run). `matabar.online` and `www` (which redirects to the apex) are served by that Cloud Run service through domain mappings in `europe-west4`; there is no other host (the former static hosting and the `home.matabar.online` preview address were retired in phase 2 of #64). The former `personal-infra` and `matabar.online` repositories are retired; do not recreate them. Their resources were forgotten from the GitHub unit's state (`removed` blocks, since dropped); never reuse those addresses.
- **Repository Layout**: The root holds only repo-wide files (`.github/`, `AGENTS.md`, `CLAUDE.md`, `README.md`, `CODEOWNERS`, `.tool-versions` (bun only), `mise.toml`, `package.json`, `bun.lock`, `nx.json`, `tsconfig.common.json`, `eslint.config.mjs`, `.gitignore`, `.env.example`, and the Nx agent files below). Deployables live under `apps/<name>` (today `apps/home`). Infrastructure lives under `infra/` (`root.hcl`, `live/`, `modules/`, `.tflint.hcl`, `trivy.yaml`). Shared code goes under `packages/<name>` (today `packages/ui`, shadcn components, imported as `@workspace/ui`, and `packages/auth`, session cookie verification, imported as `@workspace/auth`). Bun workspaces (`apps/*`, `packages/*` in the root `package.json`) resolve it; `tsconfig.common.json` and `eslint.config.mjs` at the root are the shared TypeScript and ESLint configuration for every JavaScript project. Every project has a `project.json` with tags (`type:app|package|infra`, `scope:<name>`) and check targets. A new project adds a directory and a `project.json`; nothing existing moves (see the root README, "Adding a project"). Boundaries between tags are enforced by the `@nx/enforce-module-boundaries` ESLint rule in the root `eslint.config.mjs` (`@nx/eslint-plugin`, pinned in `bun.lock`; it needs no `nx.json` plugin), so the existing `lint` targets and the `lint` job fail on a violation: `type:app` may depend on `type:package`; `type:package` only on `type:package`; `type:infra` on none. The rule covers JS/TS imports only (the licensed Conformance plugin is not used). Inside a project, import its own files relatively, never through its package name. Terragrunt runs from `infra/`, and `get_repo_root()` paths carry the `infra/` prefix.
- **Live Layout**: Units live under `infra/live/prod/gcp/europe-west3/` (`projects/matabar-prod/` and `bootstrap/`) and, for Cloud Run (Cloud Run domain mappings are not offered in `europe-west3`), under `infra/live/prod/gcp/europe-west4/projects/matabar-prod/` with its own `region.hcl`. Nothing under `europe-west3/` moves. Cloud Run units list the bootstrap units in `dependencies` and take the runtime and deploy service account addresses from `env.hcl`. OpenTofu owns the Cloud Run service and ignores its image; the deploy workflow owns the running image.
- **Unit selection**: Terragrunt's native Git filter picks the units to plan and apply, set as `TG_FILTER=...[<base>...HEAD]` in `.github/workflows/terragrunt-run.yml` (pull request base SHA, `origin/main` on branch pushes, `github.event.before` on `main`; empty for the daily drift plan and manual Deploy runs, which cover every unit). Never reintroduce hand-written selection logic or mix a Git filter with path filters (that can run a unit twice). Never pass `--filter-allow-destroy`: removed units are excluded, and destroying one is a manual decision. Tooling or `.tool-versions` changes select no unit (`infra/.tool-versions` included); `validate` covers them and the daily drift plan is the full-plan safety net. Units skip themselves in CI with an `exclude` block keyed on an environment variable (`CI` for bootstrap units, `GITHUB_TOKEN` for the GitHub unit). `.github/scripts/terragrunt-ci.sh` only sets the `changes` output and renders `plan.md`; keep it that small. It runs through `nx run infra:plan|apply`, which first runs `require-workload-identity.sh`.
- **PR Checks**: `.github/workflows/pr-checks.yml` starts with a `changes` job that runs `nx show projects --affected` (script `nx-affected-projects.sh`) and outputs the affected projects as JSON; other jobs use it in `if:`. Affected detection is Nx's: a project is affected by files under its root and by its `inputs` (shared named inputs in `nx.json`: root `.tool-versions` (bun), CI config under `.github/`, `nx.json`; `home` also takes `package.json` and the shared TypeScript and ESLint configuration; any lockfile change affects every project). The `title` job checks the pull request title (see Commit scopes). Each check is its own job (`fmt`, `validate`, `tflint`, `trivy`, `lint`, `typecheck`, `test`, `build`, `image`, `links`) running `nx affected -t <target>`. Base: merge base on pull requests, `origin/main` on branch pushes. Project jobs skip when unaffected, and every job must be listed in the `needs` and `allowed-skips` of the final `ci` job, which always runs and fails on any failed or cancelled job. The `links` job is advisory only (external links, checked on the prerendered HTML after a build). The `image` job builds the `apps/home` container and fails if it does not serve the page or holds a real Node (a `node` that is not the symlink to Bun). `ci` is the only required status check of the `protect-main` ruleset (`required_checks`); never add individual job names there. Only `plan-comment` may write to the PR; fork PRs get no cloud credentials (the `plan` job condition stays). The `nx-config` job runs `check-nx-config.sh` and is part of `ci`.
- **Nx in credentialed jobs**: `terragrunt-run.yml` (plan and apply) runs Nx with cloud credentials. These rules are mandatory:
    1. No Nx in jobs that run untrusted code: fork PRs get no credentials.
    2. A credentialed job runs only `nx run <project>:<target>`; never `nx affected`, `show`, `graph` or `import`, and no `nrwl/nx-set-shas` (`setup-nx` input `set_shas: "false"`). Unit selection stays Terragrunt's Git filter; the "is infra affected" gate stays in the unprivileged `changes` job.
    3. `bun install --frozen-lockfile --ignore-scripts` (inside `setup-nx`) runs before authentication; nothing installs or updates Nx afterwards.
    4. Authentication comes last: Google auth and the App token run after the install and right before the single `nx run` step.
    5. No Nx side state: `NX_NO_CLOUD=true`, `NX_DAEMON=false`, `NX_LOAD_DOT_ENV_FILES=false`, `--skip-nx-cache`, `--loadDotEnvFiles=false`, no cache restore step. `nx.json` has no `plugins`, `tasksRunnerOptions`, `nxCloudId`, `nxCloudAccessToken`, `nxCloudUrl`, `nxCloudEncryptionKey`, `extends`, `cacheDirectory` or `sync` (the `nx-config` job enforces it, and the credentialed `plan` job needs it).
    6. Permissions stay `contents: read`, `id-token: write`; the step gets no token beyond the GitHub App token: the plan App for plan (its key a `github-plan` environment secret, so only `main` reads it; pull request and branch-push plans get no GitHub token), the apply App, whose key is a `production` environment secret, for apply (`infra/README.md`, "GitHub Apps"). No personal access token.
    7. Apply runs only on `main` (push or manual dispatch), after the `production` approval, from the code that merged.
    8. The workflow step is `bun --bun nx run infra:<mode>` plus `env`; logic lives in the target and `terragrunt-ci.sh`.
    No Nx cache is shared between jobs (`.nx/` stays on the runner). Never connect Nx Cloud (`neverConnectToCloud` in `nx.json`).
- **Secrets**: Never commit `*.tfstate`, `*.tfvars`, `.env`, PEM files, or credential JSON. There is no VM and no SSH key in this repo.
- **Public repository**: `matabar/matabar` is public. Never commit personal data either: email addresses, home or office IPs, or anything identifying beyond the GitHub login. Commit with the GitHub noreply address.

## CI Workflows
- **Use published actions**: Workflows configure existing, well-maintained published actions (`with`, `env`). Write custom code only when no suitable action exists.
- **No inline logic**: Custom code lives in `.github/scripts/` (or a local action under `.github/actions/`), never inline. No workflow step has a multi-line `run` block, inline `actions/github-script` code, or shell logic such as `||` fallbacks; a step names a script or action and passes inputs. Expressions (`||`, `==`) in `env` and `with` are configuration and fine.
- **Application deploy**: `.github/workflows/deploy-home.yml` builds, pushes and deploys `apps/home` with published actions only (`google-github-actions/auth` and `deploy-cloudrun`, `docker/*`), as the deploy service account over Workload Identity Federation. No Nx and no repository code run in that credentialed job beyond the Docker build, and the trigger is `push` to `main` or `workflow_dispatch`, never `pull_request_target`. The file name is part of the identity's trust (`deploy_workflow` in `infra/modules/gcp/github-wif`).
- **Local actions**: A composite `action.yml` follows the same rule: it calls published actions or a script, not inline shell.
- **Adopting an action**: Pin it to a full commit SHA with a version comment (Dependabot's `github-actions` entry keeps it current), give the job minimal permissions, and pass secrets or cloud credentials only to the official action for that purpose.
- **Tools**: Versions are pinned once per tool, next to the project that uses it: `infra/.tool-versions` (opentofu, terragrunt, tflint, trivy), `apps/home/.tool-versions` (lychee), and the root `.tool-versions` (bun, needed by Nx and the JavaScript projects everywhere; Dependabot cannot read it, so bump it by hand). mise reads the directory it runs in plus its parents; `mise run install` installs every project's pins. CI installs with `jdx/mise-action` and `working_directory` set to the project (no hand-written tool lists); no Nx input or script maps tools to projects: a pin inside a project root affects that project, the root pin affects all. Nx comes from the root `bun.lock` via `bun install --frozen-lockfile --ignore-scripts`. **Bun, not Node**: always run Nx as `bun --bun nx ...` (never `npx`, `bunx` or the bin directly): the `#!/usr/bin/env node` shebang would otherwise pick the `node` preinstalled on runners and developer machines. `--bun` works from any directory (`bunfig.toml` does not) and `BUN_OPTIONS: "--bun"` in `pr-checks.yml` is a safety net only. Checks that also run locally are Nx targets, so CI and `mise run check` share one definition. The `.github/actions/setup-nx` composite installs tools and Nx and, unless `set_shas` is `"false"`, sets the Nx base and head with `nrwl/nx-set-shas`.

## Workflow & Git
- **Branching**: 
    - Mandatory `feature/<name>` branches.
    - **One concern per pull request**. Do not mix unrelated changes. A PR must be reviewable on its own.
    - **Stack dependent work**. Branch from the previous PR and target that branch. Independent work branches from `main`.
    - **NO DIRECT COMMITS TO MAIN**: Committing directly to the `main` branch is strictly forbidden. 
    - **Enforcement**: The `protect-main` ruleset requires pull requests. A local pre-commit hook gives early feedback; install it with `mise generate git-pre-commit --write --task=pre-commit` (the `pre-commit` task in `mise.toml`, no hand-written hook scripts). All changes must be merged via pull requests or internal branch merges following a successful plan and validation.
- **Commits**: Strict **Conventional Commits**.
- **Commit scopes**: One stable scope per project, so history stays greppable as projects are added. Scope is optional, but if present it must be one of:
    - `infra`: everything under `infra/` (units, modules, state, DNS, GitHub settings).
    - `home`: `apps/home`.
    - `ui`: `packages/ui`.
    - `auth`: `packages/auth`.
    - `ci`: `.github/workflows`, `.github/actions`, `.github/scripts`.
    - `deps`: dependency and tool-version bumps (`dependabot.yml`, any `.tool-versions`).
    - `repo`: repo-wide files (`AGENTS.md`, `README.md`, `CODEOWNERS`, `mise.toml`, `.gitignore`).
    - A new `apps/<name>` or `packages/<name>` uses its directory name as scope. Do not use sub-areas such as `github`, `dns`, or `hooks`; put those in the description.
    - Enforced on the **pull request title** by the `title` job in `.github/workflows/pr-checks.yml` (`amannn/action-semantic-pull-request`), which feeds `ci`. Its `scopes` input must match this list: adding an `apps/<name>` or `packages/<name>` project adds its scope there and here, in the same PR.
    - **Merge method**: squash only (ruleset and repository settings in `infra/`), so the pull request title is the commit subject on `main` and the title check covers every commit. Individual commit messages inside a PR are not checked.
- **Atomicity**: One logical change per commit.
- **Worktrees**: When creating git worktrees (`/worktree`, split-to-PRs, parallel feature work):
    - Use the **git branch name** as the worktree directory name (slashes preserved).
    - Do **not** prefix with PR numbers (`pr1-`, `pr2-`, etc.).
    - Path pattern: `~/.cursor/worktrees/<WORKTREE_ID>/<branch-name>/` (e.g. `feature/dns-zone`, not `pr1-feature/dns-zone`).
    - For multi-repo batches under one `WORKTREE_ID`, keep the branch-name leaf; do not insert numeric PR ordinals.

## Nx Agent Support
- **Official setup**: Committed by `npx nx configure-ai-agents` for Claude Code (`.claude/settings.json` enables the `nx` plugin from `nrwl/nx-ai-agents-config`), Codex (`.codex/`), Gemini (`.gemini/`) and OpenCode (`opencode.json`, `.opencode/`), with shared skills in `.agents/skills`. The Nx MCP server is `npx nx mcp`. Refresh with `npx nx configure-ai-agents`; check with `--check=all`. **Node exception**: the generated agent files (`npx nx mcp` in `opencode.json`, `.codex/config.toml`, `.gemini/settings.json`; `node` calls in the `monitor-ci` skills) still name `npx`/`node` because Nx does not switch to Bun. They matter only on a developer machine running those agent CLIs and are left as generated. The other Node use is GitHub's own runtime for JavaScript actions (`actions/checkout`, `jdx/mise-action` and so on), which this repo cannot replace. Do not hand-edit the generated files or the block between the `nx configuration` markers below.
- **Nx Cloud**: The generated skills mention Nx Cloud features. They do not apply: this repo never connects to it.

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