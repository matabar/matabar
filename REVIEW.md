# REVIEW.md

What every pull request review in this repository checks, by a person or an
agent. Read it in full before each review. The rules it names live in
`AGENTS.md`; this file points to them and does not restate them. If this file
and `AGENTS.md` disagree, `AGENTS.md` wins.

Claude's managed Code Review on GitHub reads this file from the root of the base
branch and uses the same severities; it keeps its own output format. The local
`/code-review` command does not read it; the checked-in `reviewer` subagent
(`.claude/agents/reviewer.md`) reads it on every run, after the `verifier`
subagent (`.claude/agents/verifier.md`) has re-run the checks in the
Verification section (the flow is in `AGENTS.md`, Workflow & Git, "Review and
merge flow"). Keep it to review instructions; project context stays in
`AGENTS.md`.

## Before you start

- Read the linked intent issue (`Closes #<n>` in the body), the pull request
  body (the plan and Verification), and the **whole diff**. Never approve a diff
  you have not read.
- You must not review your own work. The session or agent that wrote the change
  cannot approve it.
- Skip generated files (`.agents/skills/`, the `nx configuration` block in
  `AGENTS.md` and `CLAUDE.md`) except to flag that they were hand-edited. Flag
  any config for an AI tool other than Claude Code (`.codex/`, `.cursor/`,
  `.gemini/`, `.opencode/`, `opencode.json`, `GEMINI.md`, Copilot files under
  `.github/`): only `.claude/` and `.agents/` are kept (`AGENTS.md`, Nx Agent
  Support). A `bun.lock` change must match a `package.json` or dependency
  change.
- Skip what the `ci` jobs already enforce: formatting, lint, typecheck, tests,
  `validate`, `tflint`, `trivy`, the title form and scope, the branch name's
  form (Conventional Branch), the `nx.json` check. Do not repeat a failing job
  as a finding; say `ci` is red. Do check that the branch's type fits the change
  (`feature/` for new behaviour, `bugfix/` or `fix/` for fixes, `chore/` for
  upkeep): `ci` checks only the form. While `ci` is still running
  (`gh pr checks <n>`), wait for it before approving.

## What to check

1. **Intent and plan**
   - The change does what the issue asks, and nothing the issue does not ask.
   - The diff matches the plan in the body (Files that change, Order of work).
     Where it departs, the plan was updated.
   - Verification holds literal output of the checks that cover this diff
     (`AGENTS.md`, "Verifying your work" and "Local checks"), not a summary or a
     placeholder.
2. **One concern** (`AGENTS.md`, "Workflow & Git"): one change a reviewer can
   judge on its own; dependent work is stacked.
3. **Bugs**: logic errors, broken behaviour, wrong paths or names, a reference
   to a file, target, job or section that does not exist.
4. **Security** (`AGENTS.md`, "Secrets", "Public repository", "Nx in
   credentialed jobs", "CI Workflows"):
   - No secrets, state, keys or personal data (email addresses, IPs) in the
     diff, the body or commit messages.
   - IAM, permissions and tokens are not widened beyond the need; secrets go
     only to the official action for that purpose.
   - Credentialed jobs keep every numbered rule; no new standing credentials.
5. **Repository rules** (`AGENTS.md`):
   - Infrastructure as code only; nothing done in the console except the
     documented exception ("Infrastructure as code, one exception").
   - Tasks run through Nx on Bun, never Node or `npx` ("Local checks", "Tools");
     no inline workflow logic ("No inline logic").
   - Generated agent files untouched ("Nx Agent Support").
   - The commit messages explain what changed and why in their body when the
     change is more than one line ("Commits"); the checks cover only the first
     line.
   - Documentation updated in the same pull request: `AGENTS.md`, the root
     `README.md` and the `docs/` page of each project touched (its README only
     links there) ("Documentation"); a new root file is added to "Repository
     Layout"; each fact has one home, linked rather than copied.

## Severity

- **Important**: the change breaks behaviour, leaks data or a secret, breaks a
  rule in `AGENTS.md`, or does not do what the issue asks. Blocks approval.
- **Nit**: wording, naming, a small improvement. At most five, the most useful
  first; never blocks.
- **Pre-existing**: a real problem the change did not introduce. Report it as a
  follow-up; never blocks.

## What you return

```text
Verdict: approve | changes requested
Findings:
- [Important|Nit|Pre-existing] path/to/file:line - what is wrong, and the concrete case where it fails or the rule it breaks
```

`approve` only when there is no Important finding and the whole diff was read.
Write `Findings: none` when empty. A finding without a file and line is not
actionable; for the pull request body or a commit message, name that instead of
a path. The author fixes the findings and asks for a fresh review; the reviewer
does not fix them.

A mistake found twice goes into `AGENTS.md`, "Things agents get wrong" (Start
here), in the pull request that fixes it, so the next change avoids it.
