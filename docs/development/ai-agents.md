# AI agent conventions

[AGENTS.md](../../AGENTS.md) (imported by `CLAUDE.md`) opens with "Start here": the commands, the definition of done (checks pass and their output goes in the pull request's Verification section; fix the code, not the test) and the mistakes agents have made in this repository. A mistake made twice is added there in the same pull request that fixes it.

Claude Code is the only AI tool configured here. The official Nx agent support is committed for it: `.claude/settings.json` enables the `nx` plugin (with the Nx MCP server), and the shared Nx skills sit in `.agents/skills`. Configs for other agents (Codex, Cursor, Gemini, OpenCode, Copilot) are not kept and are listed in `.gitignore`. Refresh with `bun --bun nx configure-ai-agents --agents claude --no-interactive`; never without `--agents claude`, since the prompt offers every agent (details in `AGENTS.md`, Nx Agent Support).

`.claude/settings.json` also carries a hand-written `permissions` block for Claude Code: it pre-approves the safe inner loop (`bun run check`, `bun run check:all`, the two `bun --bun nx affected` and `run-many` check commands, the Nx check targets by name, exact read-only `git` commands and `gh` view, list, diff and checks commands) so sessions do not stop on prompts, and denies reading or editing local state, `.env`, `*.tfvars`, PEM, key and credential files. Changing commands (apply, push, merge, `gcloud` writes) still prompt. Allow rules take effect once you trust the folder; deny rules apply at once. The exact rules and their limits are in `AGENTS.md` (Secrets, Nx Agent Support).

Claude Code hooks (`hooks` in `.claude/settings.json`, Bun scripts in [`.claude/hooks/`](../../.claude/hooks/)) are the deterministic layer behind the skills: `protect-files.ts` refuses, with a reason, agent edits to secret-shaped files, the generated Nx skills in `.agents/skills/` and the generated block between the `nx configuration` markers in `AGENTS.md` and `CLAUDE.md`; `format-hcl.ts` formats an edited `.tf` or `.hcl` file under `infra/` through `nx run infra:fmt-fix --files=<file>`; `approval-gate.ts` stops an agent's `Bash` command that applies, destroys, imports or changes state, changes Google Cloud, writes GitHub settings or force-pushes, and asks the owner in the permission prompt (it refuses where no prompt can be shown). The file hooks fail open and cover only Claude Code's file tools; the approval gate fails safe. The gated set and its limits are in [infra/README.md](../../infra/README.md#approval-gate); details in `AGENTS.md` (Nx Agent Support, "Claude Code hooks").

This repository follows strict conventions for AI agents as defined in [AGENTS.md](../../AGENTS.md).

Repository-owned skills live under `.claude/skills/` (not touched by `nx configure-ai-agents`): [`terragrunt-unit`](../../.claude/skills/terragrunt-unit/SKILL.md) walks the rules for adding or changing a Terragrunt unit (see [infrastructure docs](../infrastructure/index.md)), and [`ci-workflow`](../../.claude/skills/ci-workflow/SKILL.md) the rules for adding or changing a workflow, job, composite action or CI script (see [Nx and pull request checks](nx-and-checks.md)).

Repository-owned Claude Code subagents live under `.claude/agents/`: [`reviewer`](../../.claude/agents/reviewer.md) reviews a pull request by [REVIEW.md](../../REVIEW.md) with read-only tools, and [`verifier`](../../.claude/agents/verifier.md) re-runs the checks in a pull request's Verification section and reports whether they match. Ask for one by name ("use the reviewer subagent on pull request N"); Claude Code picks up a new or changed definition without a restart. Rules in `AGENTS.md` (Workflow & Git, "Review and merge flow"; Nx Agent Support).

**Key Rules:**

- **No Direct Commits to Main**: All work must be performed in feature branches.
- **One Concern Per PR**: Stack dependent pull requests; do not bundle unrelated changes.
- **Phased Planning**: Every non-trivial task requires a phased plan.
- **Conventional Commits**: Strict adherence to commit message standards.
