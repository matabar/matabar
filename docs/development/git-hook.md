# Git hooks

Three optional hooks, run by [Lefthook](https://lefthook.dev) (pinned in
`package.json` and `bun.lock`, configured in `lefthook.yml`). `commit-msg`
checks the commit message against the conventions
(`.github/scripts/check-commit-message.sh`, the same script as the `title` job).
It lets Git's own subjects through (`Merge ...`, `Revert "..."`, `fixup!`), so
update a branch with `git merge --no-edit origin/main` and keep the subject Git
writes; a hand-written `merge: ...` subject is rejected, since `merge` is not a
Conventional Commits type.
`pre-push` checks the branch name against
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
`.git/hooks`). The `main` guard compares the current branch name with `main`, so
a commit on a detached HEAD is not blocked:

```bash
bun --bun lefthook install
```

Claude Code sessions also run three hooks from `.claude/settings.json` (see
[AI agent conventions](ai-agents.md)). Nothing else is enforced locally. The
hooks are feedback; CI decides: the `title` job checks the pull request title
(the commit subject on `main`), the `branch` job the branch name, and `validate`
runs on every pull request.
