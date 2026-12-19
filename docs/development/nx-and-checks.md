# Nx and pull request checks

[Nx](https://nx.dev) (pinned in `package.json`, installed with
`bun install --frozen-lockfile --ignore-scripts`) is the monorepo tool. Each
project has a `project.json` that declares its checks as targets with their
inputs; `nx.json` holds the shared named inputs (`flake.nix` and `flake.lock`,
CI config, `nx.json`). Nx Cloud is never connected (`neverConnectToCloud`);
caching is local only (`.nx/`, gitignored).

| Project                      | Targets                                                                                                                                                                                                                                                                                                               | Tags                           |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| `infra`                      | `fmt`, `validate`, `tflint`, `trivy` (checks); `plan`, `apply` (CI only); `fmt-fix`; `tg` (manual Terragrunt, local only, refuses `CI=true`); `bootstrap-plan`, `bootstrap-apply` (the bootstrap units in apply order, local only, refuse `CI=true`); `provider-mirror`, `provider-lock`, `remove-unit-locks` (below) | `type:infra`, `scope:platform` |
| `home`                       | `fmt` (Prettier), `fmt-fix`, `lint`, `typecheck`, `test`, `build`, `image` (container build and smoke test, needs Docker), `links-external` (advisory, needs the network), `shadcn-refresh` (re-adds the shadcn components and records their hashes, needs the registry)                                              | `type:app`, `scope:home`       |
| `repo` (root `project.json`) | `fmt` (shfmt on every tracked `*.sh`, Prettier on `.claude/hooks/*.ts`, the root `*.mjs`, every `*.md` and `docs/**/*.json`), `lint` (ShellCheck, markdownlint-cli2, and the guard that fails on a `README.md` at the root, under `.github/` or under `docs/`); `fmt-fix` (all in place)                              | `type:repo`, `scope:repo`      |

**Every check target declares `inputs`.** `nx affected -t <target>` selects a
project only when a changed file is one of the target's inputs, and a target
with no `inputs` sees only the project's own files, not the shared inputs above.
The infra `validate`, `tflint` and `trivy` targets therefore declare
`"inputs": ["default"]`, as `fmt` does, so a change to CI config, `flake.nix` or
`flake.lock` selects them locally as it does in CI (#395). Check a new target
with `bun --bun nx show projects --affected -t <target>` after touching a file
under `.github/scripts/`.

**The provider mirror.** `infra:provider-mirror` fills `infra/.provider-mirror/`
with the fork's provider zips pinned in `infra/provider-mirror.sha256` and fails
on any SHA-256 mismatch; `infra:validate` and `infra:tg` depend on it, and
`terragrunt-run.yml` runs it before authentication. `infra:provider-lock`
records the mirrored zips' hashes in the GitHub module's `.terraform.lock.hcl`
when the pin changes, replacing the provider's old entry itself
(`.github/scripts/provider-lock.sh`). Both need the network and are never
cached. How the provider is installed and bumped is in
[GitHub repositories](../infrastructure/github-repositories.md#installing-the-forks-provider).
`infra:remove-unit-locks` deletes the gitignored lock copies that older
Terragrunt runs left in unit directories; it needs no network, is never cached,
and `infra:validate`, `infra:tg` and `infra:bootstrap-*` depend on it (the
"Provider lock files" paragraph under
[Run the checks locally](#run-the-checks-locally)).

**Affected detection.** A project is affected when a changed file is in its
root, or is a shared input: `flake.nix`, `flake.lock`, `.github/workflows`,
`.github/actions`, `.github/scripts`, `.github/dependabot.yml`, `nx.json`, and
(for `home`) `package.json` and `docs/`, which `home` serves at `/docs`. A
change to `bun.lock` affects every project (Nx treats any lockfile change that
way). JavaScript projects also take the root `tsconfig.common.json` and
`eslint.config.mjs`. The root `repo` project owns every file outside the other
projects (`.github/`, `.claude/`, the root docs and config) and takes every
`*.sh` as input, so a change to a shell script anywhere, or to a root file,
affects it. All tools come from one dev shell, so a change to `flake.nix` or
`flake.lock` affects every project.

The uncredentialed checks run in one `checks` job: it sets up the dev shell and
Nx once and runs
`nx affected -t fmt validate tflint trivy lint typecheck test build` in one Nx
call (script `nx-affected-checks.sh`), so Nx picks the affected projects and
runs their tasks in parallel (`--parallel=8`, measured in #463: most infra tasks
wait on the network or disk, so eight beat Nx's default of three on the 4-core
runner), and runs nothing when none is affected (the job then passes rather than
skips). `nrwl/nx-set-shas` supplies the base: the merge base with the target
branch. Nx runs every task even after one fails, so a red `checks` job reports
every failing target at once; the script lists the failed and stopped tasks
(`home:lint`, `infra:tflint` and so on) in the job's step summary, and the step
log has each task's output under its id. The step sets the job token for
`tflint`'s ruleset download, so every task of the one Nx call sees it, including
the dependencies' code that `home:test` and `home:build` run; `checks` therefore
keeps read-only permissions (`contents` and `actions` read) and never gets a
write permission. An advisory step then runs `nx affected -t links-external`: it
checks external links in the Markdown under `docs/` and the `home` sources,
without a build, runs also when the checks failed, and never fails the job
(`continue-on-error`). `image` (the container build and smoke test, the longest
check, which needs Docker) keeps its own job beside `checks`, likewise with no
`if`. Until #457 each target had its own job behind `changes` (the #168 choice
to cut shared work rather than fold jobs together); one job now pays the setup
once instead of about a dozen times, and the checks no longer wait for
`changes`.

**A new check target.** An uncredentialed check target with a new name is added
to the target list of the `checks` job's `nx-affected-checks.sh` call, never
given a job of its own, and to every copy of the local check commands in the
same pull request: the commands under
[Run the checks locally](#run-the-checks-locally), their short forms in the root
`package.json`, the commands in [AGENTS.md](../../AGENTS.md) ("Start here"), the
`permissions.allow` entries for them in `.claude/settings.json` (plain and
`nix develop --command` forms), and the allowed commands in
`.claude/agents/verifier.md` (step 3), so the local definition of done and the
verifier run it too; a target with the name of one already listed runs for every
project that has it with no workflow change. Only a target that needs what the
`checks` job must not have gets its own job, as `image` (Docker, the longest
check) and the credentialed `plan` do.

The `changes` job runs `nx show projects --affected` (script
`nx-affected-projects.sh`) and outputs the affected projects as JSON for the
plan alone: `plan / terragrunt` runs only when `infra` is affected, and
`plan-comment` comments only then. Branch pushes run no checks (they would
repeat the pull request's run on the same commit), so open a pull request, a
draft if it is not ready, to get them. A new commit cancels the run for the
previous one; so do a title change and a new base branch, so the newest run
decides `ci`; a body edit runs in its own concurrency group, so it never cancels
a run that is checking a commit. A re-run of a workflow run (an attempt after
the first) runs in a group of its own, so it never cancels and is never
cancelled: a re-run keeps its run's old check suite, while `protect-main` reads
`ci` from the newest suite on the head, so a re-run that cancelled a newer run
would leave that run's failed `ci` in force however the re-run ended (#422). To
clear a failed `ci` on a head, re-run the newest `PR checks` run for that head.
`plan / terragrunt` starts once `changes` passes, beside `checks` rather than
after the infra checks, because it is read-only and on the critical path. A
final `ci` job always runs (`re-actors/alls-green`). It fails when any job that
ran failed or was cancelled, or when a job that is not in its `allowed-skips`
was skipped, and passes when the listed jobs were skipped. Every job goes in the
`needs` of `ci`, and in `allowed-skips` only if it may skip; `changes`,
`conventions`, `checks` and `image` must run, so they are not there. `ci` is the
only required status check of the `protect-main` ruleset (`required_checks`);
never add an individual job name there. The `conventions` job checks the naming
conventions without Nx, on every pull request, Dependabot's included: the branch
name (AGENTS.md, "Branching") and the pull request title (AGENTS.md, "Commits").
The `dev-shell-nx` composite runs `check-nx-config.sh` before it installs Nx
(see
[Nx in credentialed jobs](../infrastructure/plan-deploy-drift.md#nx-in-credentialed-jobs),
rule 5), so in `changes` a failing check fails the job and keeps `plan` from
starting. Both were jobs of their own until #468; they now ride on jobs that
already load the dev shell, so a run has two jobs fewer. Only `plan-comment` may
write to the pull request, and fork pull requests get no cloud credentials (the
`plan` job condition stays).

**Every task through Nx.** Checks, plan, apply, formatting, manual Terragrunt
and the site build are Nx targets. Plan and apply run in jobs that hold cloud
credentials, so those jobs follow
[Nx in credentialed jobs](../infrastructure/plan-deploy-drift.md#nx-in-credentialed-jobs):
install Nx and fill the provider mirror (`nx run infra:provider-mirror`) before
authentication, run one `nx run infra:<mode>` after it, no
`affected`/`show`/`graph`, no Nx Cloud, daemon, cache or dotenv loading, and the
`check-nx-config.sh` step of `dev-shell-nx` that rejects `plugins` in `nx.json`.
The few tasks that stay outside Nx are listed under [Outside Nx](#outside-nx).

Adding or changing a workflow, job or CI script: the Claude Code skill
[`ci-workflow`](../../.agents/skills/ci-workflow/SKILL.md) walks the rules under
[Workflow rules](#workflow-rules) below and the pull request checks above, in
[Plan, deploy and drift](../infrastructure/plan-deploy-drift.md), and in
[AGENTS.md](../../AGENTS.md#ci), and ends with the checks that cover `.github/`.
It only points there; the rules stay in those pages.

The infra checks (and `plan / terragrunt`) are described in
[Plan, deploy and drift](../infrastructure/plan-deploy-drift.md), the site
checks in [home docs](../apps/home.md#checks).

## Workflow rules

These hold for every workflow, job, composite action and CI script under
`.github/`; [AGENTS.md](../../AGENTS.md#ci) keeps a one-line summary of each.

- **Use published actions.** Workflows configure existing, well-maintained
  published actions (`with`, `env`). Write custom code only when no suitable
  action exists.
- **No inline logic.** Custom code lives in `.github/scripts/` (or a local
  action under `.github/actions/`), never inline. No workflow step has a
  multi-line `run` block, inline `actions/github-script` code, or shell logic
  such as `||` fallbacks; a step names a script or action and passes inputs.
  Expressions (`||`, `==`) in `env` and `with` are configuration and fine.
- **Local actions.** A composite `action.yml` follows the same rule: it calls
  published actions or a script, not inline shell.
- **Adopting an action.** Pin it to a full commit SHA with a version comment.
  Dependabot's `github-actions` entry keeps it current; it scans
  `.github/workflows` and, through the `/.github/actions/*` glob, every local
  composite action, so a new one needs no `dependabot.yml` change. Give the job
  minimal permissions, and pass secrets or cloud credentials only to the
  official action for that purpose.
- **Credentialed jobs.** A job that runs Nx with cloud credentials or a GitHub
  App token (today `terragrunt-run.yml`) follows
  [Nx in credentialed jobs](../infrastructure/plan-deploy-drift.md#nx-in-credentialed-jobs).
  The site's deploy job is the other credentialed job and runs no Nx; its rules
  (published actions only, no Nx, never `pull_request_target`, a file name the
  deploy identity trusts) are in [home docs](../apps/home.md#deploy).
- **Tools.** One dev shell defines every tool, in CI too (see
  [Run the checks locally](#run-the-checks-locally)). If a job uses a tool, it
  loads the dev shell: the only tools a job may take from the runner without it
  are bash, git and coreutils (what a host has without the dev shell, as
  locally). A job that only runs published actions (`plan-comment`, `ci`,
  `deploy-home`) or plain bash and git (`base` in `deploy.yml`, which also runs
  `deploy-changes.sh`) loads nothing; `conventions` runs the branch check before
  it loads the dev shell, and loads none for Dependabot. The
  `.github/actions/dev-shell` composite is the one way to load it: it installs
  Nix, loads the dev shell from its environment file
  ([CI dev shell](#ci-dev-shell)) and drops the Nix access token. The job token
  reaches only the Nix installer, for Nix's own downloads, and is dropped before
  any repository step or credential uses a token. Jobs that need no Nx call it
  directly (`conventions`, the `issue` job of `drift.yml`, the `report` job of
  `deploy.yml`, `cleanup` in `branch-cleanup.yml`, `warm` in
  `dev-shell-cache.yml`); the `.github/actions/dev-shell-nx` composite calls it,
  then runs the `nx.json` check `check-nx-config.sh`, then
  `bun install --frozen-lockfile --ignore-scripts` and, unless `set_shas` is
  `"false"`, sets the Nx base and head with `nrwl/nx-set-shas`. There is no Nix
  store cache anywhere; the one cache is the dev shell's environment file
  ([CI dev shell](#ci-dev-shell)). Nx always runs as `bun --bun nx`, because the
  `#!/usr/bin/env node` shebang would otherwise pick the `node` preinstalled on
  runners and developer machines; `--bun` works from any directory
  (`bunfig.toml` does not), and `BUN_OPTIONS: "--bun"` in `pr-checks.yml` is a
  safety net only. The `oven/bun` tag in `apps/home/Dockerfile` follows the dev
  shell's Bun by hand ([home docs](../apps/home.md#checks)).

## Outside Nx

Every task on the repository's own files is an Nx target, so CI and the local
checks share one definition. This is the complete list of what stays outside Nx,
with the reason for each; a new script or step outside Nx is added here.

- Published actions, including `plan-comment`, the drift issue steps, the title
  action in `conventions` and `ci`.
- Install and bootstrap of the toolchain (`cachix/install-nix-action`,
  `dev-shell-env.sh`, `load-dev-shell-env.sh`, `bun install`, the `dev-shell`
  and `dev-shell-nx` composites), since Nx is installed by it.
- The wrapper `nx-affected-checks.sh` (the `checks` job): it runs `nx affected`
  with the targets it is given and only adds the step summary of failed tasks,
  so the checks themselves stay Nx targets.
- The glue scripts `nx-affected-projects.sh`, `find-open-issue.sh`,
  `render-drift-issue.sh` and `deploy-blocked-issue.sh`: they write workflow
  outputs, call `gh`, or render the drift issue body in the `issue` job of
  `drift.yml` and the blocked deploy issue in the `report` job of `deploy.yml`,
  neither of which installs Nx.
- The glue script `deploy-changes.sh`: the `base` job of `deploy.yml` writes
  with it whether the site and `infra/` changed since the last successful
  Deploy, with plain bash and git and no Nx, before any job holds credentials.
- The glue script `delete-leftover-branches.sh`: the `cleanup` job of
  `branch-cleanup.yml` deletes leftover branches with the job token and installs
  no Nx ([Branch cleanup](branch-cleanup.md)).
- The glue script `nix-drop-access-token.sh`: it removes the job token that
  `cachix/install-nix-action` writes into the Nix configuration, once the dev
  shell is realised, and fails if the configuration is missing.
- The `nx.json` config check `check-nx-config.sh` (a step of the `dev-shell-nx`
  composite, before Nx is installed): it guards Nx's own configuration, so it
  must not run Nx.
- The Lefthook hooks (`lefthook.yml`): in `pre-commit` the
  refuse-commits-on-`main` guard and `format-staged.sh`, which skips unsafe
  paths and then calls `infra:fmt-fix`; in `commit-msg`
  `check-commit-message.sh`; in `pre-push` `check-branch-name.sh`.
- The convention scripts `check-branch-name.sh` and `check-commit-message.sh`
  (also the `conventions` job): plain bash, so they run without Nx (the
  `conventions` job loads the dev shell for the text tools that
  `check-commit-message.sh` runs).
- The hook launcher `dev-shell.sh`: it runs the pre-commit formatter and the
  Claude Code hooks with the dev shell's tools when they start outside it,
  through the environment `nix print-dev-env` saves, so it must not run Nx
  itself.
- The Claude Code hook scripts under `.claude/hooks/`: agent glue that must
  answer in milliseconds; the formatting hook still formats through
  `infra:fmt-fix`.

## Run the checks locally

[AGENTS.md](../../AGENTS.md#start-here), "Start here", holds the short list of
commands every task needs; this page holds the full one, and the targets of each
project are in the table above. [New machine](../getting-started/new-machine.md)
covers the install, and the other pages link here. Run them before pushing:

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
bun --bun nx run repo:fmt-fix                        # format shell scripts (shfmt), Markdown and the Prettier files of the root project in place
bun --bun nx graph --file=graph.html                 # project graph
```

**Cloud sessions and `home:image`.** `image` needs Docker, and behind the
outbound TLS-re-signing proxy of Claude Code cloud sessions its `bun install`
fails with `SELF_SIGNED_CERT_IN_CHAIN`. Such a session runs every other target
locally and, in the pull request's Verification section, says `image` was not
run locally and links the green `image` job of the `ci` run for the exact head.
No CA goes into the Dockerfile or the published image (AGENTS.md, "Verifying
your work").

**Cloud sessions and `infra:tflint`.** `tflint --init` downloads the `google`
ruleset plugin from the GitHub API at run time, and the same proxy refuses that
call with 403, so the target fails before linting. Such a session runs every
other target locally and, in the Verification section, says `tflint` was not run
locally and links the green `checks` job of the `ci` run for the exact head,
whose log shows `infra:tflint` passing. The target is not weakened in CI
(AGENTS.md, "Verifying your work").

The Nx commands need bun, OpenTofu, Terragrunt, TFLint, Trivy, lychee,
ShellCheck, shfmt, markdownlint-cli2 and curl (for `infra:provider-mirror`) on
the `PATH`: install [Nix](https://nixos.org/download/) with flakes enabled and
run the commands inside `nix develop` (or let direnv with nix-direnv load
`.envrc`), then run `bun install --frozen-lockfile --ignore-scripts` once.
`flake.nix` defines the tools and `flake.lock` pins them (nixpkgs-unstable); it
is the source of truth for the dev shell and for CI, and Dependabot's `nix`
ecosystem bumps it. A local tool that differs from the lock is stated in the
pull request, and CI, which installs from the lock, decides. Nix is required
locally. Each line runs a set of targets on every project that has them
(`nx affected -t` or `nx run-many -t`, never a hand-written project list), so a
new project is covered without a change; to run Nx by hand (`bun --bun nx ...`,
never `npx`: the `--bun` flag keeps Nx on Bun even when `node` is installed),
run it from the repository root inside the dev shell. A missing tool fails its
target with "command not found". On Linux the dev shell also sets
`MATABAR_SHARP_LIBRARY_PATH` to Nix's `libstdc++`, which the prebuilt `sharp`
binaries of `apps/home` need under Nix's Bun (without it they fail with
`libstdc++.so.6: cannot open shared object file`). Only the targets that load
`sharp` (today `home:test`) put it on `LD_LIBRARY_PATH`, in their command: set
for the whole shell, Nix's `libstdc++` would also reach host programs started
from it, which can fail on a host with an older glibc. `tflint --init` downloads
a ruleset from the GitHub API; set `GITHUB_TOKEN` if you hit its rate limit.

CI installs Nix with `cachix/install-nix-action`, loads the dev shell from its
environment file ([CI dev shell](#ci-dev-shell), cached from `main` only) and Nx
with `bun install --frozen-lockfile --ignore-scripts`. Nx and the JavaScript
dependencies are pinned by `bun.lock`, and Dependabot (`bun` ecosystem) bumps
them. Node is still used only by GitHub's runtime for JavaScript actions (see
`AGENTS.md`, Agent tooling).

Provider lock files: the tracked `.terraform.lock.hcl` is the one in the module
(for example `infra/modules/github/repos/`), the only lock. Terragrunt copies
the unit's directory over the module in its cache, so a unit-level copy under
`infra/live/` would win; `infra/root.hcl` sets
`copy_terraform_lock_file = false` so Terragrunt no longer writes one, and
`infra:remove-unit-locks` (`.github/scripts/remove-unit-lock-copies.sh`) deletes
the gitignored copies that earlier runs left (#234, #489). `infra:validate`,
`infra:tg` and `infra:bootstrap-*` depend on it, so a copy that lists old
providers or versions never reaches `init`. The lock inside a unit's
`.terragrunt-cache` needs nothing: Terragrunt replaces it with the module's
whenever the module's files change.

## CI dev shell

Locally, `nix develop` (or direnv) evaluates `flake.nix`, which first downloads
the nixpkgs source (about 1.4 GB unpacked). CI skips that on almost every job:
the `dev-shell` composite loads the dev shell from a small environment file kept
in the GitHub Actions cache, and evaluates the flake only when the cache has no
entry for it.

1. **Restore.** `actions/cache/restore` looks up
   `dev-shell-x86_64-linux-<hash>`, where the hash covers `flake.nix`,
   `flake.lock` and the generator `.github/scripts/dev-shell-env.sh`.
2. **Generate on a miss.** A miss (a pull request that changes the flake,
   Dependabot's `flake.lock` updates included, or the warm-up run on `main`
   after one merges) runs `nix develop` once, as CI did before
   [#371](https://github.com/matabar/matabar/pull/371), and inside it
   `dev-shell-env.sh` writes the file: the exported variables of
   `nix print-dev-env --json .#devShells.x86_64-linux.default` (it says which
   are left out and why) and the store paths they reference.
3. **Load.** `.github/scripts/load-dev-shell-env.sh` parses the file (it never
   sources it: only `realise` and `env` lines count), fetches the store paths
   from cache.nixos.org (signatures checked by Nix; substitutes only, nothing
   builds) and exports the variables to the later steps the way `nix develop`
   sets them: the dev shell's `PATH` and `XDG_DATA_DIRS` before the host's,
   every other variable that differs from the host's. The `shellHook` is not run
   on a hit; it repairs git hooks and prunes branches, and does nothing in CI.
4. **Save, on `main` only.** After a miss on `refs/heads/main`,
   `actions/cache/save` stores the file under the same key. Pull request runs
   never save. `dev-shell-cache.yml` makes sure that happens right after a
   merge: on a push to `main` that changes `flake.nix`, `flake.lock`, the
   generator, the loader or the composite, its one job (no secret,
   `contents: read`) only checks out and runs the composite, so the next pull
   request hits. Deploy cannot be relied on for it, since it loads the dev shell
   only when `infra/` changed. `dev-shell-cache.yml` is therefore the immediate
   saver. The scheduled runs on `main` (the `cleanup` job of
   `branch-cleanup.yml` and the daily drift run, both of which load the dev
   shell) are a best-effort backstop only: GitHub may start those runs late or
   skip some (the cleanup schedule is in [Branch cleanup](branch-cleanup.md),
   the daily plan in
   [Plan, deploy and drift](../infrastructure/plan-deploy-drift.md)). The
   workflow can also be run by hand on `main`.

Nothing is committed and nothing needs regenerating by hand, so a Dependabot
`flake.lock` pull request passes with no human step, and nothing changes on a
Mac. The trade-off is speed on a miss: those jobs take about as long as they did
before #371.

**The one cache, and why it is safe.** The rest of CI keeps no cache (no Nix
store cache, no Nx cache), because some jobs hold cloud credentials. This entry
is the narrow exception (owner decision,
[#372](https://github.com/matabar/matabar/issues/372)): it is a few kilobytes of
text, not binaries, and GitHub scopes caches by branch. A run on `main` restores
only entries saved on `main`; a pull request run restores its own entries or
`main`'s, and saves none, so its own branch could at most affect itself (a pull
request whose code changes this composite already runs that code). A fork's run
can never write to `main`'s scope. So the credentialed jobs on `main` (Deploy's
plan and apply, the site deploy, drift) load only an environment that merged
code generated. A pull request's own `plan` job loads `main`'s entry, or on a
miss what that job generated from the pull request's flake, which is code it
already runs. The loader treats the file as data. An entry that is not read for
7 days is evicted. Eviction is unlikely while pull request runs keep reading the
entry, since each hit keeps it in use; scheduled reads of the `cleanup` job of
`branch-cleanup.yml` are only a backstop, because scheduled runs are best
effort. If an entry is evicted anyway, the next run on `main` that misses saves
a new one: a merge that changes the files `dev-shell-cache.yml` watches, a
Deploy run on `main` that changes `infra/` (it then loads the dev shell), a
scheduled run, or a manual run. Until then those jobs miss.
