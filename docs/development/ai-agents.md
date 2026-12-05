# AI agent conventions

[AGENTS.md](../../AGENTS.md) is the one source of the rules for AI agents.
`CLAUDE.md` only imports it, so Claude Code reads the same file as everyone
else. This page is a map of the agent setup; each rule lives in the place it
links to.

- **Where to start**: "Start here" in [AGENTS.md](../../AGENTS.md) holds the
  commands, the definition of done and the mistakes agents have made in this
  repository. The workflow rules (branches, commits, review and merge) are in
  its "Workflow & Git" section, summarized for people in
  [Contributing](contributing.md).
- **Tools configured**: Claude Code only. The Nx plugin and the shared Nx skills
  come from `nx configure-ai-agents`, run with `--agents claude`; the command,
  and why `CLAUDE.md` is a thin import, are in the "Nx Agent Support" section of
  [AGENTS.md](../../AGENTS.md).
- **Permissions**: the hand-written `permissions` block of
  `.claude/settings.json` pre-approves the check commands and the reviewer's
  `gh api` reads, prompts again for risky forms of those reads, and denies
  secret files; the hard rule is in "Secrets" of [AGENTS.md](../../AGENTS.md),
  the pattern notes are in "Secret files" below, and the rest is in its "Nx
  Agent Support".
- **Hooks**: Bun scripts in [`.claude/hooks/`](../../.claude/hooks/) that guard
  secret files, format edited HCL, and ask the owner before a command that
  applies, destroys or changes cloud or GitHub state (the reviewer's issue
  filing alone passes without a prompt). The set and its limits are in
  [Approval gate](../infrastructure/approval-gate.md) and in "Nx Agent Support"
  of [AGENTS.md](../../AGENTS.md).
- **Skills** in [`.agents/skills/`](../../.agents/skills/), which Claude Code
  reads through the `.claude/skills` symlink:
  [`terragrunt-unit`](../../.agents/skills/terragrunt-unit/SKILL.md) for
  Terragrunt units and OpenTofu modules (see the
  [infrastructure docs](../infrastructure/index.md)), and
  [`ci-workflow`](../../.agents/skills/ci-workflow/SKILL.md) for workflows, jobs
  and CI scripts (see [Nx and pull request checks](nx-and-checks.md)), beside
  the Nx skills `nx-workspace` and `link-workspace-packages`.
- **Subagents** in [`.claude/agents/`](../../.claude/agents/):
  [`verifier`](../../.claude/agents/verifier.md) re-runs the checks in a pull
  request's Verification section, and
  [`reviewer`](../../.claude/agents/reviewer.md) reviews it by
  [REVIEW.md](../../REVIEW.md). Ask for one by name ("use the reviewer subagent
  on pull request N").

## Secret files

The `permissions.deny` rules in `.claude/settings.json` refuse Claude Code's
file tools, and the shell file commands it recognises such as `cat`, on these
patterns: `*.tfstate` and `*.tfstate.*`, `*.tfvars`, `*.tfvars.json`, `.env`,
`.env.local`, `.env.*.local`, `.env.development`, `.env.production` and
`.env.test`, `*.pem`, `*.p12`, `*.key`, `*credentials*.json`, `.terraformrc`,
`terraform.rc` and `~/.config/gcloud/`. The `protect-files` hook refuses writes
to the same list with a reason.

- The `.env` variants are named one by one so the committed `.env.example` stays
  readable: a `!` negation cannot carve out of a `//`-anchored rule.
- The patterns start at the filesystem root (`//**/`), so they match at any
  depth anywhere on disk, and a session in `.claude/worktrees/` is still refused
  on the main checkout's state.
- A service-account key under its default `<project>-<hash>.json` name is not
  matched, which is why keys stay outside the repository tree.
- The rules are best effort, not a sandbox: a script or `grep -r` can still
  reach the files.
