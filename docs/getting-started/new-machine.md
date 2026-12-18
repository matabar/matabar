# New machine

Everything the checks run comes from the dev shell (`flake.nix`, pinned by
`flake.lock`). Nothing else is assumed from a contributor's own machine
configuration. What a new machine needs before the setup below:

| Need                                                                                                  | Why                                                                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Nix](https://nixos.org/download/) with flakes turned on                                              | The dev shell. The upstream installer leaves flakes off: add `experimental-features = nix-command flakes` to `~/.config/nix/nix.conf` (the Determinate Systems installer turns them on). |
| git                                                                                                   | Cloning, the pre-commit hook, `infra:fmt-fix`.                                                                                                                                           |
| Docker (a running daemon)                                                                             | `home:image`, which is part of `bun run check`: it builds the container and smoke-tests it with curl (from the dev shell).                                                               |
| Network to GitHub, the Nix cache, the npm registry and Docker Hub                                     | Installing the tools and dependencies; `tflint --init` uses the GitHub API (set `GITHUB_TOKEN` if rate-limited).                                                                         |
| Optional: [direnv](https://direnv.net) with [nix-direnv](https://github.com/nix-community/nix-direnv) | Loads the dev shell on `cd` (`.envrc`); otherwise run `nix develop`.                                                                                                                     |
| Owner only: the Google Cloud CLI (`gcloud`)                                                           | Credentials for local `infra:tg` and the bootstrap targets; checks need none.                                                                                                            |

Then, from the repository root:

```bash
nix develop                                     # or: direnv allow
bun install --frozen-lockfile --ignore-scripts
bun --bun lefthook install
bun run check
```

Bun, OpenTofu, Terragrunt, TFLint, Trivy, lychee, ShellCheck, shfmt,
markdownlint-cli2 and curl need not be installed globally; if they are, the dev
shell's copies come first on the `PATH` inside it. The git pre-commit hook and
the Claude Code hooks enter the dev shell on their own when started outside it
(`.github/scripts/dev-shell.sh`), so a GUI git client or a Claude Code session
started from another terminal uses the pinned tools too.

The dev shell also sets `fetch.prune=true` for git (through `GIT_CONFIG_*`
variables, so no git config file changes): a `git fetch` or `git pull` inside it
drops the remote-tracking refs of branches GitHub deleted after a merge. Local
branches are not touched; delete a merged one with `git branch -d <name>`. Run
`git fetch --prune` once, or reload the shell, on a clone that already lists
deleted branches.

The dev shell also installs the git hooks when they are missing and unsets a
stale `core.hooksPath` in the clone's `.git/config`
([Git hooks](../development/git-hook.md)); after `bun install`, re-enter the
shell once on a clone that was set up before.

The hooks keep their own copy of the shell's environment in `.dev-shell/`
(gitignored, a Nix GC root, so `nix-collect-garbage` keeps it), built in the
background on their first call. Only the first build in a clone blocks: until it
ends, the approval gate blocks `Bash` calls with a message to retry. After a
`flake.lock` bump the hooks keep the previous tools until the rebuild ends
([Hooks](../development/ai-agents.md#hooks), "Launcher").
