# AI agent conventions

[AGENTS.md](../../AGENTS.md) is the one source of the rules for AI agents.
`CLAUDE.md` only imports it, so Claude Code reads the same file as everyone
else. `AGENTS.md` keeps the short rules every task needs; this page holds how
the agent tooling works inside. Read it before you change
`.claude/settings.json`, `.claude/hooks/`, `.claude/agents/`, `.agents/skills/`
or the Nx agent files, or when a hook or a permission prompt blocks you and you
need to know why. Each fact has one home: the approval gate's rules are in
[Approval gate](../infrastructure/approval-gate.md).

- [Where to start](#where-to-start)
- [Nx setup](#nx-setup)
- [Permissions](#permissions)
- [Hooks](#hooks)
- [Skills](#skills)
- [Subagents](#subagents)
- [Secret files](#secret-files)

## Where to start

"Start here" in [AGENTS.md](../../AGENTS.md) holds the commands, the definition
of done and the mistakes agents have made in this repository. The workflow rules
(branches, commits, review and merge) are in its "Workflow & Git" section,
summarized for people in [Contributing](contributing.md).

## Nx setup

Claude Code is the only AI tool configured in this repo.
`nx configure-ai-agents` set it up: `.claude/settings.json` enables the `nx`
plugin from `nrwl/nx-ai-agents-config`, which brings the Nx MCP server, and the
shared Nx skills it wrote to `.agents/skills` are kept.

- **Other agents**: nothing for them is committed (no `.codex/`, `.cursor/`,
  `.gemini/`, `.opencode/`, `opencode.json`, `GEMINI.md` or Copilot files under
  `.github/`), and `.gitignore` lists those paths (with
  `.github/copilot-instructions.md`) so a stray run cannot add them back. Nx has
  no setting that limits the agents; it writes files only when
  `configure-ai-agents` runs, and in its automatic mode it updates only agents
  that are already configured plus the agent it detects.
- **Refresh and check**:
  `bun --bun nx configure-ai-agents --agents claude --no-interactive` and
  `bun --bun nx configure-ai-agents --agents claude --check`. Never run it
  without `--agents claude`, since the interactive prompt offers every agent.
- **A frozen snapshot**: Nx writes `.agents/skills` only for Codex, Cursor or
  Gemini, so the Claude refresh leaves it as committed. Those skills are a
  snapshot on purpose, kept as the owner asked, and no command refreshes or
  checks them. Only the skills useful here are kept (`nx-workspace` and
  `link-workspace-packages`); #265 removed the rest, for these reasons:
  `monitor-ci`, `nx-cloud-api`, `nx-cloud-cache-investigator` and
  `nx-cloud-ci-failure-review` need Nx Cloud (`neverConnectToCloud`);
  `nx-plugins` and `nx-import` add `plugins` to `nx.json`, which
  `check-nx-config.sh` refuses; `nx-generate` needs plugin generators, and
  projects are added by hand ([Adding a project](adding-a-project.md));
  `nx-run-tasks` repeats Commands with `npx`. Do not restore them.
- **Thin `CLAUDE.md`**: it holds only the `@AGENTS.md` import, inside the
  `nx configuration` markers, so Nx writes its rules into `AGENTS.md` and leaves
  `CLAUDE.md` alone, and there is one copy. Do not hand-edit the generated files
  or the block between the markers; the `protect-files` hook refuses it.
- **Node exception**: the only Node use is GitHub's own runtime for JavaScript
  actions (`actions/checkout`, `google-github-actions/auth` and so on), which
  this repo cannot replace.

## Permissions

`.claude/settings.json` is not only generated content: its `permissions` block
is hand-written, and the refresh must keep it.

- **`allow`** pre-approves the read-only and local-check loop: `bun run check`
  and `bun run check:all` (they only run the two Nx commands and install
  nothing), the two merged `bun --bun nx affected` and `run-many` check commands
  from Commands, the exact `bun --bun nx` check commands for each tool group and
  each project's check targets by name, the same check commands prefixed with
  `nix develop --command` (the verifier's form, which puts the dev shell's tools
  on the `PATH` in a session started outside it), `nx show`, a few exact
  read-only `git` commands such as `git status` and `git diff` with no
  arguments, the `gh` view, list, diff and checks subcommands, and the reviewer
  subagent's REST reads: `gh api -X GET` on this repository's pull requests,
  issues, issue lists and check runs.
- **`ask`** makes those `gh api` rules prompt again when the rest of the line
  sets another method or another host, adds a header, or reads a local file into
  the request (`-F`, `--field`, `--input`), because `*` in a Bash rule matches
  any text.
- **The reviewer's issue `POST`** has no allow rule: the approval gate allows
  that exact call itself and asks for every other shape
  ([Approval gate](../infrastructure/approval-gate.md)).
- **`deny`** is the secret-file list under "Secrets" in
  [AGENTS.md](../../AGENTS.md); the patterns are under "Secret files" below.
- **Never allowed**: anything that installs, and anything that applies, deploys,
  pushes, merges or changes cloud or GitHub state: no `infra:plan`,
  `infra:apply`, `infra:tg`, bootstrap or `fmt-fix` target, no wildcard
  `nx run`, no other `gh api` call, no `gcloud` or `git push`, and no `git`
  wildcard (`git diff`, `log` and `show` take `--output=<file>`, and
  `git diff --no-index` or `git blame --contents` print any file, denied ones
  included). Allow only exact read-only or check commands. Claude Code merges
  the lists with user and managed settings, and a deny anywhere wins.

## Hooks

Hooks are deterministic guardrails behind the skills, registered in the `hooks`
block of `.claude/settings.json` (hand-written, like `permissions`; keep it when
refreshing the generated files). Each is one Bun script under
`.claude/hooks/<name>.ts`, with shared helpers in `.claude/hooks/lib.ts`, never
Node and never inline shell in the settings.

- **Behaviour**: hooks are fast and file-scoped, use no network (the scripts
  themselves; the `dev-shell.sh` launcher may download the dev shell in the
  background on a cold call), read only their input and the file being edited
  (never a secret file's contents), and fail open: a crash exits 1, which Claude
  Code reports but does not block on, so a broken hook never stops legitimate
  work (the `permissions.deny` rules stay the backstop for secrets). The one
  exception is the approval gate, which fails safe: its settings entry has
  `"onFailure": "block"`, so a crash, a timeout or a missing Bun blocks the
  `Bash` call, and an error in its own analysis blocks a command that mentions a
  gated tool. The approval gate is also the one hook that writes a file of its
  own: a local, gitignored decision log (`.claude/logs/approval-gate.jsonl`) of
  every answer it gives, which never changes a decision
  ([Approval gate](../infrastructure/approval-gate.md#decision-log)).
- **Launcher**: the settings start each hook as
  `.github/scripts/dev-shell.sh bun <script>` (the approval gate with
  `--block`). Inside the dev shell (`MATABAR_DEV_SHELL`, set by `flake.nix`,
  also under direnv) it runs the dev shell's `bun` directly. Outside it, with
  `nix` on the PATH, it runs the command in the dev shell's environment as
  `nix print-dev-env` saved it in `.dev-shell/` (gitignored) in the checkout,
  with no Nix evaluation (about 0.1 s), so a session started outside the dev
  shell needs no global Bun and gets the pinned tools. `.dev-shell/profile` is a
  Nix GC root, so a garbage collection keeps the tools. When `.dev-shell/` is
  missing (a fresh clone) or was built from a different `flake.nix` or
  `flake.lock`, the launcher builds it in the background, in its own process
  group, logging to `.dev-shell/build.log`, one build at a time (two overlapping
  after a dead build's lock is cleared are harmless): the build outlives the
  hook that started it, so a build longer than a hook's 10 s timeout no longer
  starts over on every call (#503). Meanwhile a call runs on the previous build
  if there is one; with none, it waits up to 5 s and then fails with a message
  to retry (the approval gate blocks the call, `--block` makes it exit 2 so
  Claude reads the message; the other hooks fail open). The first call after the
  build ends runs normally, so nothing needs a terminal. Nix with flakes turned
  off makes the build fail; the message then points to the log. With no `nix`
  either, it falls back to whatever `bun` the PATH has, and without one every
  edit shows a hook error and the hooks are off (the approval gate then blocks
  every `Bash` call).
- **Scope**: a checkout is recognised by `nx.json`, `AGENTS.md` and
  `infra/root.hcl` together, so other repositories on disk are not affected.
- **`protect-files.ts`** (`PreToolUse` on `Edit`, `MultiEdit`, `Write`,
  `NotebookEdit`) denies, with a reason, edits to the secret-file list under
  "Secrets" (anywhere on disk), to the generated Nx skills
  (`.agents/skills/nx-workspace/` and `.agents/skills/link-workspace-packages/`,
  also when reached through the `.claude/skills` symlink) and to the block
  between the `nx configuration` markers in the root `AGENTS.md` and
  `CLAUDE.md`. Edits elsewhere in those two files, `.claude/settings.json`, the
  repository's own skills and every other file pass.
- **`format-hcl.ts`** (`PostToolUse` on `Edit`, `MultiEdit`, `Write`) formats an
  edited `infra/**/*.tf` or `*.hcl` file through
  `nx run infra:fmt-fix --files=<file>` (from the repository root, with the
  tools on the `PATH`), so only that file changes. A path with characters
  outside letters, digits, `.`, `_`, `-` and `/` is skipped, because the target
  single-quotes the path for the shell and a quote in a name would end that
  quoting before the target's own refusal runs; the pre-commit hook skips such
  paths for the same reason. A formatting error goes back to Claude and never
  undoes the edit.
- **`approval-gate.ts`** (`PreToolUse` on `Bash`) parses the command as shell
  (chains, pipes, subshells, `$(...)`, quoting, `env`/`sudo`/`xargs`-style
  wrappers, `bun --bun`, `sh -c`, `eval`). For `nix`, `nix-shell` and `direnv`,
  whose forms are too many to parse, it checks every command the line could run
  instead and asks when the line names a gated tool and a changing verb. It
  answers `ask` for a gated command, `deny` in `bypassPermissions` and `dontAsk`
  mode and wherever the prompt may not reach the owner (Remote Control, the
  desktop app, an entry point other than a terminal `claude` or VS Code), and
  `allow` in every mode for one exact command only, the reviewer's issue filing,
  checked on the raw line before the parse and only inside the `reviewer`
  subagent. When part of a command cannot be parsed or the program is computed,
  it asks if the command mentions a gated tool. Apart from the three repository
  scripts (`terragrunt-bootstrap.sh`, `terragrunt-local.sh`, `terragrunt-ci.sh`)
  and aliases or functions defined in the same line, it does not follow scripts,
  aliases or programs the command runs. The gated set, the modes and the known
  bypasses are in [Approval gate](../infrastructure/approval-gate.md).
- **Limits**: the other hooks see only Claude Code's file tools: a file written
  through `Bash` is not checked, and no hook sees commands run outside the
  `Bash` tool (the user's own terminal, MCP tools). A hook is not a permission
  rule: the formatting hook runs the scoped `fmt-fix` target even though
  `permissions.allow` does not list it.
- **A new hook** adds a script and a `hooks` entry, and is tested by piping
  sample hook input into the script, with one allowed and one blocked case at
  least. The approval gate keeps at least 15 of each in
  `.claude/hooks/approval-gate.test.ts`, run with
  `bun test ./.claude/hooks/approval-gate.test.ts` on every change to it. The
  `repo` project's `fmt` target formats the hooks with Prettier, and nothing
  else checks them (no `lint` or test target).

## Skills

Every skill lives under `.agents/skills/<name>/SKILL.md`, the shared skills
directory that other agents read:

- [`terragrunt-unit`](../../.agents/skills/terragrunt-unit/SKILL.md) for
  Terragrunt units and OpenTofu modules (see the
  [infrastructure docs](../infrastructure/index.md)).
- [`ci-workflow`](../../.agents/skills/ci-workflow/SKILL.md) for workflows, jobs
  and CI scripts (see [Nx and pull request checks](nx-and-checks.md)).
- The Nx skills `nx-workspace` and `link-workspace-packages`.

Claude Code reads skills only from `.claude/skills`, so `.claude/skills` is a
committed symlink to `../.agents/skills` (Claude Code loads a project skills
symlink that points inside the project) and holds nothing else. Add a skill
under `.agents/skills`, never in place of the link.

`nx configure-ai-agents` cannot overwrite the repository's skills: the Claude
refresh never writes `.agents/skills`, and the Codex, Cursor or Gemini copy
(never run here) writes only Nx's own skill names, so a repository skill never
takes an Nx skill's name. Only the two Nx skills are treated as generated (by
the `protect-files` hook, the Prettier, markdownlint and ESLint ignores and
review); the repository's own skills are hand-written and checked like any other
Markdown. A skill points to the rule's source (`AGENTS.md`, a `docs/` page)
instead of copying it.

## Subagents

Claude Code subagents live under `.claude/agents/<name>.md`:
[`verifier`](../../.claude/agents/verifier.md) re-runs the checks in a pull
request's Verification section, and
[`reviewer`](../../.claude/agents/reviewer.md) reviews it by
[REVIEW.md](../../REVIEW.md). Ask for one by name ("use the reviewer subagent on
pull request N"), with `@agent-reviewer`, or with the Agent tool and
`subagent_type` set to the name. Claude Code watches `.claude/agents/` and picks
up a new or changed definition without a restart.

Once `ci` is green on a head, start both at once, as two Agent tool calls in one
message, so they run in parallel; when and how often to run them, and what the
merge needs, is in `AGENTS.md` (Workflow & Git, "Review and merge flow"). They
can share the checkout because neither changes tracked files or Git state (the
verifier's check targets write only build output and the Nx cache), but the
verifier stops if `HEAD` is not the pull request's head, so do not commit, merge
or switch branches until both have returned.

- **Definition**: each has a `name`, a `description` that says when to use it,
  and a `tools` list limited to what the job needs. `reviewer` reads the pull
  request and the repository (the read-only `gh` and `git` commands that
  `permissions.allow` lists, plus the REST reads its definition names).
  `verifier` runs only the check commands that `permissions.allow` lists, plus
  the REST pull request reads its definition names. It runs each check as
  `nix develop --command <command>`, so the pinned tools of `flake.nix` are on
  the `PATH` in a Claude Code cloud session too, which starts outside the dev
  shell (#335); such a session needs `nix` on the `PATH`, and without it the
  verifier reports `could not verify` instead of installing anything.
- **No writes**: neither edits, commits, pushes, merges, comments on a pull
  request or changes cloud or GitHub state. The reviewer's one write is the
  out-of-scope issue (a REST `POST` to `repos/matabar/matabar/issues`, only for
  an Out-of-scope finding, as `REVIEW.md` and its definition say).
- **The limit is the instructions**: `tools` cannot limit Bash to some commands,
  so both keep `Bash` and rely on the project `permissions` (subagents inherit
  them: in default mode anything outside `allow` prompts, and a deny wins) and
  on their instructions, which are the only limit when the parent session runs
  in auto, `acceptEdits` or `bypassPermissions` mode (the subagent takes the
  parent's mode). `Edit`, `Write` and `NotebookEdit` are in `disallowedTools`.
- **Rules**: they point to `REVIEW.md` and `AGENTS.md` instead of copying rules;
  change a rule there, not in a definition.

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
