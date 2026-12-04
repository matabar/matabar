# matabar

Monorepo for the `matabar.online` stack: GCP foundation, DNS, GitHub configuration, and the site (Next.js on Cloud Run), managed with OpenTofu and Terragrunt. The only things made in the Google Cloud console are the Google Auth Platform configuration and one OAuth client, which no API can create (see [infra/README.md](infra/README.md#the-one-console-exception-google-auth-platform)).

This repository is public. Its history was rewritten on 2026-11-27 to drop
author email addresses and the retired VM stack's SSH allowlist IPs. Never
commit personal data.

## Layout

The root holds only repo-wide files (`.github/`, `AGENTS.md`, `README.md`, `REVIEW.md`, `CODEOWNERS`, `flake.nix`, `flake.lock`, `.envrc`, `lefthook.yml`, `package.json`, `bun.lock`, `nx.json`, `CLAUDE.md`, `tsconfig.common.json`, `eslint.config.mjs`, `.prettierrc.json`, `.prettierignore`, `.gitignore`, `.env.example`). Each project lives in its own directory and keeps its own README; this file stays a map.

| Path | Project | Docs |
| --- | --- | --- |
| `infra/` | GCP project, state bucket, DNS, GitHub settings (OpenTofu + Terragrunt) | [infra/README.md](infra/README.md) |
| `packages/ui/` | shadcn/ui components shared by the apps (`@workspace/ui`) | [packages/ui/README.md](packages/ui/README.md) |
| `packages/auth/` | Session cookie verification for apps on `matabar.online` (`@workspace/auth`) | [packages/auth/README.md](packages/auth/README.md) |
| `apps/home/` | The site (project `home`): a Next.js app on Bun, built as a container for Cloud Run and serves `matabar.online` | [apps/home/README.md](apps/home/README.md) |

CI lives in `.github/workflows/`: `pr-checks`, `deploy`, `drift` and `terragrunt-run` serve infra (see its README); `deploy-home` deploys `apps/home` to Cloud Run (see its README).

Future deployables go under `apps/<name>` and shared code under `packages/<name>`. A new project adds a directory; nothing existing moves (see [Adding a project](#adding-a-project)).

## Contributing

- **Intent**: every non-trivial change starts from a GitHub issue, the source of truth for its intent. Open it with the **Change request (intent)** form (Problem, Proposed outcome, Affected users and systems, Constraints, Open questions). The owner accepts it with a comment or rejects it by closing it as not planned. The pull request that implements it says `Closes #<n>` in its body. No `intent.md` or `spec.md` files are committed.
- **Pull requests**: the [pull request template](.github/pull_request_template.md) is where the plan lives: the `Closes #<n>` link, then Files that change, Order of work, Risks and Proof, then Verification with the literal output of the local checks (the Nx command below, or `bun run check`). Update the plan in the body when the work departs from it, so a reviewer can check the diff against it. The rule is in [AGENTS.md](AGENTS.md) (Planning & Strategy).
- **Review**: every pull request is reviewed against [REVIEW.md](REVIEW.md) (intent and plan, one concern, bugs, security, the `AGENTS.md` rules), by a person or an agent that did not write the change. The review returns a verdict and findings with file and line. The flow is: implement, run the [`verifier`](.claude/agents/verifier.md) subagent (re-runs the Verification checks and compares), run the [`reviewer`](.claude/agents/reviewer.md) subagent, then squash-merge on `approve` and a green `ci`.
- **Branches**: work on a short lowercase kebab-case branch with no prefix (for example `branch-name-check`; Claude Code cloud sessions use `claude/<name>`); never commit directly to `main`. Commit messages and pull request titles follow Conventional Commits with Google's description practice (see [AGENTS.md](AGENTS.md#workflow--git), "Commits"). One concern per pull request. Stack dependent work on the previous branch.
- **Commits**: Conventional Commits. The scope is optional; if present it is one of `infra`, `home`, `ui`, `auth`, `ci`, `deps`, `repo`, or a new `apps/<name>` or `packages/<name>` directory name. The full list is in [AGENTS.md](AGENTS.md) and is enforced on the pull request title by the `title` job of the PR checks workflow, which feeds `ci`. Pull requests are squash-merged only, so the title becomes the commit subject on `main`.
- **Style**: code and docs follow the [Google style guides](https://google.github.io/styleguide/) that apply here, enforced by the check targets (for shell scripts, ShellCheck and shfmt in the `repo` project; for TypeScript and CSS, Prettier and ESLint). Which guide covers which files, and the rules no tool checks, are in [AGENTS.md](AGENTS.md) (Style guides).
- **Documentation**: each project documents itself in its own README. Update the README of the project you change, and keep this file and `AGENTS.md` in sync.

## New machine

Everything the checks run comes from the dev shell (`flake.nix`, pinned by `flake.lock`). Nothing else is assumed from a contributor's own machine configuration. What a new machine needs before the setup below:

| Need | Why |
| --- | --- |
| [Nix](https://nixos.org/download/) with flakes turned on | The dev shell. The upstream installer leaves flakes off: add `experimental-features = nix-command flakes` to `~/.config/nix/nix.conf` (the Determinate Systems installer turns them on). |
| git | Cloning, the pre-commit hook, `infra:fmt-fix`. |
| Docker (a running daemon) and curl | `home:image`, which is part of `bun run check`: it builds the container and smoke-tests it with curl. |
| Network to GitHub, the Nix cache, the npm registry and Docker Hub | Installing the tools and dependencies; `tflint --init` uses the GitHub API (set `GITHUB_TOKEN` if rate-limited). |
| Optional: [direnv](https://direnv.net) with [nix-direnv](https://github.com/nix-community/nix-direnv) | Loads the dev shell on `cd` (`.envrc`); otherwise run `nix develop`. |
| Owner only: the Google Cloud CLI (`gcloud`) | Credentials for local `infra:tg` and the bootstrap targets; checks need none. |

Then, from the repository root:

```bash
nix develop                                     # or: direnv allow
bun install --frozen-lockfile --ignore-scripts
bun --bun lefthook install
bun run check
```

Bun, OpenTofu, Terragrunt, TFLint, Trivy and lychee need not be installed globally; if they are, the dev shell's copies come first on the `PATH` inside it. The git pre-commit hook and the Claude Code hooks enter the dev shell on their own when started outside it (`.github/scripts/dev-shell.sh`), so a GUI git client or a Claude Code session started from another terminal uses the pinned tools too. After a `flake.lock` bump, run `nix develop` once so the hooks find the new shell already built.

## Nx and pull request checks

[Nx](https://nx.dev) (pinned in `package.json`, installed with `bun install --frozen-lockfile --ignore-scripts`) is the monorepo tool. Each project has a `project.json` that declares its checks as targets with their inputs; `nx.json` holds the shared named inputs (`flake.nix` and `flake.lock`, CI config, `nx.json`). Nx Cloud is never connected (`neverConnectToCloud`); caching is local only (`.nx/`, gitignored).

| Project | Targets | Tags |
| --- | --- | --- |
| `infra` | `fmt`, `validate`, `tflint`, `trivy` (checks); `plan`, `apply` (CI only); `fmt-fix`; `tg` (manual Terragrunt, local only); `bootstrap-plan`, `bootstrap-apply` (the three bootstrap units in order, local only) | `type:infra`, `scope:platform` |
| `home` | `fmt` (Prettier), `fmt-fix`, `lint`, `typecheck`, `test`, `build`, `image` (container build and smoke test, needs Docker), `links-external` (advisory, needs the network) | `type:app`, `scope:home` |
| `ui` | `fmt` (Prettier), `fmt-fix`, `lint`, `typecheck` | `type:package`, `scope:ui` |
| `auth` | `fmt` (Prettier), `fmt-fix`, `lint`, `typecheck`, `test` | `type:package`, `scope:auth` |
| `repo` (root `project.json`) | `fmt` (shfmt on every tracked `*.sh`, Prettier on `.claude/hooks/*.ts` and the root `*.mjs`), `lint` (ShellCheck); `fmt-fix` (both in place) | `type:repo`, `scope:repo` |

**Affected detection.** A project is affected when a changed file is in its root, or is a shared input: `flake.nix`, `flake.lock`, `.github/workflows`, `.github/actions`, `.github/scripts`, `.github/dependabot.yml`, `nx.json`, and (for `home`) `package.json`. A change to `bun.lock` affects every project (Nx treats any lockfile change that way). JavaScript projects also take the root `tsconfig.common.json` and `eslint.config.mjs`. The root `repo` project owns every file outside the other projects (`.github/`, `.claude/`, the root docs and config) and takes every `*.sh` as input, so a change to a shell script anywhere, or to a root file, affects it. All tools come from one dev shell, so a change to `flake.nix` or `flake.lock` affects every project.

Every pull request starts with a `changes` job: it runs `nx show projects --affected` and the other jobs read the result. `nrwl/nx-set-shas` supplies the base: the merge base with the target branch. Branch pushes run no checks (they would repeat the pull request's run on the same commit), so open a pull request, a draft if it is not ready, to get them. A new commit cancels the run for the previous one; so do a title change and a new base branch, so the newest run decides `ci`; a body edit runs in its own concurrency group, so it never cancels a run that is checking a commit. `plan / terragrunt` starts once `changes` and `nx-config` pass, beside the other checks rather than after the infra checks, because it is read-only and on the critical path. Each check is its own job (`fmt`, `validate`, `tflint`, `trivy`, `lint`, `typecheck`, `test`, `build`, `image`, `links`) running `nx affected -t <target>`, so a failure shows under its own name and unaffected jobs are skipped. A final `ci` job always runs (`re-actors/alls-green`). It fails when any job that ran failed or was cancelled, and passes when the listed jobs were skipped. It is the one check to require: a new check job is added to its `needs`. Two jobs check the conventions without Nx: `title` (the pull request title) and `branch` (the branch name).

**Every task through Nx.** Checks, plan, apply, formatting, manual Terragrunt and the site build are Nx targets. Plan and apply run in jobs that hold cloud credentials, so those jobs follow the rules in [AGENTS.md](AGENTS.md#ci-workflows) ("Nx in credentialed jobs"): install Nx before authentication, run one `nx run infra:<mode>` after it, no `affected`/`show`/`graph`, no Nx Cloud, daemon, cache or dotenv loading, and an `nx-config` job that rejects `plugins` in `nx.json`. Outside Nx stay only published actions, toolchain install/bootstrap, the glue scripts `nx-affected-projects.sh`, `find-open-issue.sh` and `render-drift-issue.sh`, the `nx.json` check, the convention scripts `check-branch-name.sh` (the `branch` job) and `check-commit-message.sh` (the `title` job), and the Lefthook hooks (the `main` guard, `format-staged.sh`, and the commit message and branch name checks).

Adding or changing a workflow, job or CI script: the Claude Code skill [`ci-workflow`](./.claude/skills/ci-workflow/SKILL.md) walks the rules in [AGENTS.md](AGENTS.md#ci-workflows) and ends with the checks that cover `.github/`. It only points there; the rules stay in `AGENTS.md`.

The infra jobs (and `plan / terragrunt`) are described in [infra/README.md](infra/README.md#plan-deploy-and-drift), the site jobs in [apps/home/README.md](apps/home/README.md#checks).

Run the checks locally, before pushing:

```bash
bun --bun nx affected -t fmt validate tflint trivy lint typecheck test build image   # affected projects, with the tools on the PATH however installed
bun --bun nx run-many -t fmt validate tflint trivy lint typecheck test build image   # every check on every project
nix develop                                    # a shell with every pinned tool (or direnv: `.envrc` is `use flake`)
bun install --frozen-lockfile --ignore-scripts  # Nx and the JavaScript dependencies, once
bun --bun lefthook install                     # the Git hooks, once per clone
bun run check                                  # short form of the first command (affected projects)
bun run check:all                              # short form of the second command (every project)
bun --bun nx run infra:fmt                           # one target
bun --bun nx run infra:fmt-fix                       # format HCL and Terraform in place (--files=a,b for some)
bun --bun nx run repo:fmt-fix                        # format every shell script in place (shfmt)
bun --bun nx graph --file=graph.html                 # project graph
```

The Nx commands need bun, OpenTofu, Terragrunt, TFLint, Trivy, lychee, ShellCheck and shfmt on the `PATH`: install [Nix](https://nixos.org/download/) with flakes enabled and run the commands inside `nix develop` (or let direnv with nix-direnv load `.envrc`), then run `bun install --frozen-lockfile --ignore-scripts` once. `flake.nix` defines the tools and `flake.lock` pins them (nixpkgs-unstable); it is the source of truth for the dev shell and for CI, and Dependabot's `nix` ecosystem bumps it. A local tool that differs from the lock is stated in the pull request, and CI, which installs from the lock, decides. Nix is required locally. Each line runs a set of targets on every project that has them (`nx affected -t` or `nx run-many -t`, never a hand-written project list), so a new project is covered without a change; to run Nx by hand (`bun --bun nx ...`, never `npx`: the `--bun` flag keeps Nx on Bun even when `node` is installed), run it from the repository root inside the dev shell. A missing tool fails its target with "command not found". `tflint --init` downloads a ruleset from the GitHub API; set `GITHUB_TOKEN` if you hit its rate limit. CI installs Nix with `cachix/install-nix-action`, loads the dev shell with `nicknovitski/nix-develop` (no cache) and Nx with `bun install --frozen-lockfile --ignore-scripts`. Nx and the JavaScript dependencies are pinned by `bun.lock`, and Dependabot (`bun` ecosystem) bumps them. Node is still used only by GitHub's runtime for JavaScript actions and by the generated Nx agent files (see `AGENTS.md`).

## Adding a project

1. Create `apps/<name>` (deployable) or `packages/<name>` (shared code) with a `project.json`: `name`, `projectType`, `tags` (`type:app` or `type:package`, plus `scope:<name>`), and a target per check with `inputs` (start from `default`; add `{ "runtime": "<tool> --version" }` for tool versions). Mark deterministic targets `"cache": true`; the default is off. Use `nx:run-commands` for the commands.
2. If it needs a tool beyond the dev shell's, add the package to `flake.nix` (all tools are on the `PATH` for every project; `flake.lock` pins them). `check` and `check:all` need no change. Give it a README, and add a commit scope (its directory name) to `AGENTS.md` and to the `scopes` input of the `title` job in `.github/workflows/pr-checks.yml`.
3. If it adds a task that touches the repo's files (build, deploy, format), make it a target too. If it adds a check target that no job runs, add a job to `pr-checks.yml` that runs `nx affected -t <target>`, and list it in `ci`'s `needs` and `allowed-skips`. Targets that already have a job (for example `fmt`) run for the new project with no workflow change.
4. `nx show projects` should list it; `nx graph` should show it.

Boundary rules: the `@nx/enforce-module-boundaries` ESLint rule in the root `eslint.config.mjs` enforces the tags through each project's `lint` target (and so the `lint` job of `ci`): `type:app` may depend on `type:package`; `type:package` only on `type:package`; `type:infra` and `type:repo` on none. A new JavaScript project needs no extra setup beyond its tags and a `lint` target that uses the shared config; a new tag combination is added to `depConstraints` there. The rule checks JavaScript and TypeScript imports only. A project must import its own files relatively (`../lib/utils`), not through its package name, or the rule fails.

## Git hooks

Three optional hooks, run by [Lefthook](https://lefthook.dev) (pinned in `package.json` and `bun.lock`, configured in `lefthook.yml`). `commit-msg` checks the commit message against the conventions (`.github/scripts/check-commit-message.sh`, the same script as the `title` job). `pre-push` checks the branch name (`.github/scripts/check-branch-name.sh`, the same script as the `branch` job; it has no author, so it refuses `dependabot/...` branches, which only Dependabot pushes). Both are plain bash and need no dev shell. `pre-commit` refuses commits on `main` and formats (through `nx run infra:fmt-fix --files=...`, by `.github/scripts/format-staged.sh`) and re-stages staged HCL and Terraform files; a path with characters outside `[A-Za-z0-9._/-]` is skipped with a warning. The formatter runs through `.github/scripts/dev-shell.sh`, so a commit made outside the dev shell (a GUI git client, an IDE) still formats with the pinned tools: when the shell is not loaded and `nix` is on the `PATH`, it enters `nix develop` first. That needs flakes turned on (see [New machine](#new-machine)); with them off, the hook fails. `bun install --ignore-scripts` skips Lefthook's own install step, so install the hooks once per clone, after `bun install --frozen-lockfile --ignore-scripts` (it is written to `.git/hooks`). The `main` guard compares the current branch name with `main`, so a commit on a detached HEAD is not blocked:

```bash
bun --bun lefthook install
```

Claude Code sessions also run three hooks from `.claude/settings.json` (see AI Agent Conventions). Nothing else is enforced locally. The hooks are feedback; CI decides: the `title` job checks the pull request title (the commit subject on `main`), the `branch` job the branch name, and `validate` runs on every pull request.

## AI Agent Conventions

[AGENTS.md](AGENTS.md) (imported by `CLAUDE.md`) opens with "Start here": the commands, the definition of done (checks pass and their output goes in the pull request's Verification section; fix the code, not the test) and the mistakes agents have made in this repository. A mistake made twice is added there in the same pull request that fixes it.

Claude Code is the only AI tool configured here. The official Nx agent support is committed for it: `.claude/settings.json` enables the `nx` plugin (with the Nx MCP server), and the shared Nx skills sit in `.agents/skills`. Configs for other agents (Codex, Cursor, Gemini, OpenCode, Copilot) are not kept and are listed in `.gitignore`. Refresh with `bun --bun nx configure-ai-agents --agents claude --no-interactive`; never without `--agents claude`, since the prompt offers every agent (details in `AGENTS.md`, Nx Agent Support).

`.claude/settings.json` also carries a hand-written `permissions` block for Claude Code: it pre-approves the safe inner loop (`bun run check`, `bun run check:all`, the two `bun --bun nx affected` and `run-many` check commands, the Nx check targets by name, exact read-only `git` commands and `gh` view, list, diff and checks commands) so sessions do not stop on prompts, and denies reading or editing local state, `.env`, `*.tfvars`, PEM, key and credential files. Changing commands (apply, push, merge, `gcloud` writes) still prompt. Allow rules take effect once you trust the folder; deny rules apply at once. The exact rules and their limits are in `AGENTS.md` (Secrets, Nx Agent Support).

Claude Code hooks (`hooks` in `.claude/settings.json`, Bun scripts in [`.claude/hooks/`](./.claude/hooks/)) are the deterministic layer behind the skills: `protect-files.ts` refuses, with a reason, agent edits to secret-shaped files, the generated Nx skills in `.agents/skills/` and the generated block between the `nx configuration` markers in `AGENTS.md` and `CLAUDE.md`; `format-hcl.ts` formats an edited `.tf` or `.hcl` file under `infra/` through `nx run infra:fmt-fix --files=<file>`; `approval-gate.ts` stops an agent's `Bash` command that applies, destroys, imports or changes state, changes Google Cloud, writes GitHub settings or force-pushes, and asks the owner in the permission prompt (it refuses where no prompt can be shown). The file hooks fail open and cover only Claude Code's file tools; the approval gate fails safe. The gated set and its limits are in [infra/README.md](infra/README.md#approval-gate); details in `AGENTS.md` (Nx Agent Support, "Claude Code hooks").

This repository follows strict conventions for AI agents as defined in [AGENTS.md](./AGENTS.md).

Repository-owned skills live under `.claude/skills/` (not touched by `nx configure-ai-agents`): [`terragrunt-unit`](./.claude/skills/terragrunt-unit/SKILL.md) walks the rules for adding or changing a Terragrunt unit (see [infra/README.md](./infra/README.md)), and [`ci-workflow`](./.claude/skills/ci-workflow/SKILL.md) the rules for adding or changing a workflow, job, composite action or CI script (see "Nx and pull request checks" above).

Repository-owned Claude Code subagents live under `.claude/agents/`: [`reviewer`](./.claude/agents/reviewer.md) reviews a pull request by [REVIEW.md](REVIEW.md) with read-only tools, and [`verifier`](./.claude/agents/verifier.md) re-runs the checks in a pull request's Verification section and reports whether they match. Ask for one by name ("use the reviewer subagent on pull request N"); Claude Code picks up a new or changed definition without a restart. Rules in `AGENTS.md` (Workflow & Git, "Review and merge flow"; Nx Agent Support).

**Key Rules:**

- **No Direct Commits to Main**: All work must be performed in feature branches.
- **One Concern Per PR**: Stack dependent pull requests; do not bundle unrelated changes.
- **Phased Planning**: Every non-trivial task requires a phased plan.
- **Conventional Commits**: Strict adherence to commit message standards.
