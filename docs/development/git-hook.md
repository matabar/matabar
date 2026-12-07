# Git hooks

Five optional hooks, run by [Lefthook](https://lefthook.dev) (pinned in
`package.json` and `bun.lock`, configured in `lefthook.yml`). `commit-msg`
checks the commit message against the conventions
(`.github/scripts/check-commit-message.sh`, the same script as the `title` job).
It lets Git's own subjects through (`Merge ...`, `Revert "..."`, `fixup!`), so
update a branch with `git merge --no-edit origin/main` and keep the subject Git
writes; a hand-written `merge: ...` subject is rejected, since `merge` is not a
Conventional Commits type. `pre-push` checks the branch name against
[Conventional Branch](https://conventionalbranch.org/)
(`.github/scripts/check-branch-name.sh`, the same script as the `branch` job; it
has no author, so it refuses `dependabot/...` branches, which only Dependabot
pushes). Both are plain bash and need no dev shell. `pre-commit` refuses commits
on `main` and formats (through `nx run infra:fmt-fix --files=...`, by
`.github/scripts/format-staged.sh`) and re-stages staged HCL and Terraform
files; a path with characters outside `[A-Za-z0-9._/-]` is skipped with a
warning. The formatter runs through `.github/scripts/dev-shell.sh`, so a commit
made outside the dev shell (a GUI git client, an IDE) still formats with the
pinned tools: when the shell is not loaded and `nix` is on the `PATH`, it enters
`nix develop` first. That needs flakes turned on (see
[New machine](../getting-started/new-machine.md)); with them off, the hook
fails. `bun install --ignore-scripts` skips Lefthook's own install step, so
install the hooks once per clone, after
`bun install --frozen-lockfile --ignore-scripts` (it is written to
`.git/hooks`). When `flake.nix` or `flake.lock` is staged, `pre-commit` also
regenerates and stages the CI dev shell environment
(`.github/scripts/dev-shell-env-hook.sh`, through `repo:dev-shell-env-fix`; see
[CI dev shell](nx-and-checks.md#ci-dev-shell)); on a machine that is not
x86_64-linux (a Mac) it skips with a note and never blocks the commit: CI
regenerates the file on the pull request and commits it to the branch. The
`main` guard compares the current branch name with `main`, so a commit on a
detached HEAD is not blocked:

```bash
bun --bun lefthook install
```

Entering the dev shell does that for you and repairs a stale path
(`.github/scripts/ensure-git-hooks.sh`, called by the `shellHook` in
`flake.nix`). A repository-local `core.hooksPath` that points at a folder that
no longer exists (for example `.githooks`, left over from the hand-written hooks
Lefthook replaced) makes git run no hooks, and Lefthook refuses to install while
it is set. The shell unsets it in `.git/config`, installs the hooks, and prints
one line saying so. It also installs them when they are missing. A
`core.hooksPath` that points at an existing folder, or that is set in a global
config, is left alone with a warning. It does nothing in CI, inside a git hook
or before `bun install` has run (it then says to run it), and never fails the
shell. On a clone that is already broken, re-enter the shell once; by hand,
`bun --bun lefthook install --reset-hooks-path` does the same.

Two more hooks, `post-merge` and `post-checkout`, run
`.github/scripts/prune-gone-branches.sh`, and so does the dev shell when it
starts. `fetch.prune` (set by the dev shell) drops only the remote-tracking
`origin/<branch>` ref of a branch GitHub deleted; the local branch stays, marked
`[gone]` in `git branch -vv`. The script deletes every such local branch,
whether its pull request merged or was closed without merging (the
`Branch cleanup` workflow deletes both on the remote, see
[Branch cleanup](branch-cleanup.md)). It skips the checked-out branch, a branch
checked out in another worktree and a branch that never had an upstream, does
nothing in CI, never fails git, and prints one line per deletion with the
commit: restore it with `git branch <name> <sha>`. A branch whose upstream is
gone but whose last commits were never pushed is deleted too; the printed commit
and the reflog recover it. Run it by hand any time:
`.github/scripts/prune-gone-branches.sh`.

Claude Code sessions also run three hooks from `.claude/settings.json` (see
[AI agent conventions](ai-agents.md)). Nothing else is enforced locally. The
hooks are feedback; CI decides: the `title` job checks the pull request title
(the commit subject on `main`), the `branch` job the branch name, and `validate`
runs on every pull request.
