# REVIEW.md

What every pull request review in this repository checks, by a person or an
agent. Read it in full before each review. The rules it names live in
`AGENTS.md`; this file points to them and does not restate them. If this file
and `AGENTS.md` disagree, `AGENTS.md` wins.

Claude's managed Code Review on GitHub reads this file from the root of the base
branch and uses the same severities; it keeps its own output format. The local
`/code-review` command does not read it; the checked-in `reviewer` subagent
(`.claude/agents/reviewer.md`) reads it on every run, in parallel with the
`verifier` subagent (`.claude/agents/verifier.md`), which re-runs the checks in
the Verification section on the same head (the flow is in `AGENTS.md`, Workflow
& Git, "Review and merge flow"). Keep it to review instructions; project context
stays in `AGENTS.md`.

## Before you start

- Read the linked intent issue (`Closes #<n>` in the body), the pull request
  body (the plan and Verification), and the **whole diff**. Never approve a diff
  you have not read.
- You must not review your own work. The session or agent that wrote the change
  cannot approve it.
- The attribution block at the top of a pull request body is required by the
  project setup. It is an HTML comment
  (`<!-- claude-projects-attribution: ... -->`) and a line
  `_Requested by **@<login>** · [project thread](...)_`. Check that it is
  present and first in the body, and do not flag its form or ask for it to be
  removed. The name in it is the GitHub login only, as `AGENTS.md`, "Public
  repository" sets out. Flag any personal name in a pull request body or commit
  message as Important.
- Skip generated files (the Nx skills `.agents/skills/nx-workspace/` and
  `.agents/skills/link-workspace-packages/`, the `nx configuration` block in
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
  (`feature/` for new behaviour, `bugfix/` for fixes, `chore/` for upkeep): `ci`
  checks only the form. While `ci` is still running (its check runs:
  <!-- markdownlint-disable-next-line MD013 -->
  `gh api -X GET 'repos/matabar/matabar/commits/<sha>/check-runs?per_page=100' --paginate`),
  wait for it before approving.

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
4. **Security** (`AGENTS.md`, "Every task" (Secrets, Public repository) and
   "CI"; `docs/infrastructure/plan-deploy-drift.md`, "Nx in credentialed jobs"):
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
   - Generated agent files untouched ("Agent tooling").
   - The commit messages explain what changed and why in their body when the
     change is more than one line ("Commits"); the checks cover only the first
     line.
   - Documentation updated in the same pull request: `AGENTS.md`, the root
     repository README (`.github/README.md`) and the `docs/` page of each
     project touched (its README only links there) ("Documentation"); a new root
     file is added to "Repository Layout"; each fact has one home, linked rather
     than copied.

## Severity

Every finding is one of three kinds. The rule for each kind is fixed here; the
author does not choose it, and no finding is dropped.

- **Important**: the change breaks behaviour, leaks data or a secret, breaks a
  rule in `AGENTS.md`, or does not do what the issue asks. It is fixed in the
  pull request and blocks approval.
- **Nit**: wording, naming, a small improvement inside the pull request's scope.
  A correct nit is fixed in the same pull request, like any other in-scope
  finding, and blocks approval until it is fixed. Nits are not deferred and not
  capped.
- **Out-of-scope**: a correct finding the change did not introduce, or that lies
  outside the pull request's scope (a pre-existing problem included). If it
  moves the repository in the right direction, the reviewer files a GitHub issue
  for it, and lists the issue in its verdict. Never file a duplicate: before
  filing, search the open and the closed issues. If an open issue covers the
  finding, list that issue's number and link instead of filing. If a closed
  issue covered it and the finding is still open, file a new issue that links
  the closed one. Links only: the reviewer does not comment on issues. A filed
  out-of-scope finding does not block approval. An out-of-scope finding that
  does not move the repository in the right direction is not filed; the reviewer
  lists it in its verdict with the reason. Either way it is never silently
  dropped.

Scope is decided by the reviewer, not by the author. The implementing agent
fixes in-scope findings and cannot reclassify a finding as out of scope. If the
author disagrees with a finding, it says so in its reply for the next review
round, with the reason, and the reviewer decides in that round.

## What you return

```text
Verdict: approve | changes requested
Head: <the full head commit SHA that was reviewed>
Findings:
- [Important|Nit|Out-of-scope] path/to/file:line - what is wrong, and the concrete case where it fails or the rule it breaks; for Out-of-scope, the issue filed or already open, as #n and its link
```

`approve` only when there is no open Important or Nit finding, every
Out-of-scope finding has an issue (filed now or already open) listed in the
verdict, and the whole diff was read. `approve` covers only the `Head` SHA: the
author pins auto-merge (or the merge) to it, and any later commit needs a fresh
review (`AGENTS.md`, Workflow & Git, "Review and merge flow"). Write
`Findings: none` when empty. A finding without a file and line is not
actionable; for the pull request body or a commit message, name that instead of
a path. The author fixes the in-scope findings and asks for a fresh review; the
author does not classify findings or file issues, and the reviewer does not fix
anything.

A mistake found twice goes into `AGENTS.md`, "Things agents get wrong" (Start
here), in the pull request that fixes it, so the next change avoids it.
