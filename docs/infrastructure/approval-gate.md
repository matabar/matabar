# Approval gate

Locally, nothing stops a Claude Code session from running a changing command
except the permission prompt, and a permission rule or a permissive mode can
skip that. The `approval-gate.ts` hook (`.claude/hooks/`, registered for the
`Bash` tool in `.claude/settings.json`) puts the commands below behind the
owner's explicit approval. In CI there is no human approval: a change applies
once its reviewed pull request merges, and Deploy refuses a plan that destroys
or replaces anything unless the owner runs it with `allow_destroy` (see
[Plan, deploy and drift](plan-deploy-drift.md)).

**Approval route.** The owner runs a gated command from a terminal: either
directly (for example `bun --bun nx run infra:bootstrap-apply` from the
repository root, like every Nx target), or in a `claude` session started in that
terminal, where the hook pauses the command and Claude Code shows its permission
prompt (marked `[settings]`) with the reason. The owner reads the command and
approves it once, or says no. Approve only a command you mean to run now; do not
add an allow rule for a gated command. Wherever the prompt cannot be shown, or
may be answered without the owner seeing it, the hook refuses the command with
the same reason and this route (see the table below). A gated command is never
approved through Remote Control, the Claude desktop app or the phone.

**Under Remote Control.** The hook refuses a gated command in a session driven
over Remote Control, and in every Claude desktop app session, which is what
hosts Remote Control (#524). On 2026-12-19 a gated command
(`terragrunt --working-dir /nonexistent apply`) ran in such a session while the
owner saw no permission prompt at all. The records on the Mac (the session
transcript and the desktop app's log) show what happened:

- The session ran in `auto` mode, started by the desktop app
  (`CLAUDE_CODE_ENTRYPOINT=claude-desktop`, `CLAUDE_CODE_CHILD_SESSION=1`,
  `CLAUDE_CODE_BRIDGE_CHILD_HELD_TO_AUTO=1`, Claude Code 2.1.353).
- The hook answered `ask` in 372 ms, and the app emitted a permission request
  for the `Bash` call.
- Two minutes later the app logged that request as aborted, not answered on the
  Mac (an answer there logs `respondToToolPermission`), and the transcript
  records the command as accepted once with `source: user_temporary`: the prompt
  was answered from the Remote Control side, not on the Mac. The records do not
  show by whom, and the owner saw no prompt.
- No allow rule in the user, local or managed settings matches the command, and
  the decision's source is a user answer, not the auto-mode classifier. So of
  the three causes #524 listed, the remote answer is the one the records show;
  an allow rule and the classifier are ruled out.

The hook cannot tell who answers a prompt, so it decides by where the session
runs instead (`unseenPrompt` in the hook): it asks only when
`CLAUDE_CODE_ENTRYPOINT` is `cli` (`claude` started in a terminal) or
`claude-vscode` (the VS Code extension) and no `CLAUDE_CODE_BRIDGE_*` variable
is set. A Remote Control bridge variable, the desktop app's `claude-desktop`, a
missing or any other entry point (an SDK, an unknown one) get `deny`, so a new
or renamed signal errs to refusing. A cloud session (`CLAUDE_CODE_REMOTE=true`)
runs off the owner's machine without the owner's credentials and keeps the
behaviour per mode (Known bypasses).

An agent whose gated command ran without a refusal reports "it ran", which may
be a gate gap, and asks the owner whether they saw and answered a prompt. It
does not report that the gate approved or held the command, because it cannot
see the prompt or its answer.

## Gated commands

The hook looks at every command in the line (after `;`, `&&`, `||`, `|`,
newlines, inside `( )`, `$( )`, backticks and `sh -c`/`eval`/`env -S` strings),
through wrappers (`env`, `sudo`, `timeout`, `nohup`, `nice`, `xargs`, `watch`,
`find -exec`, `bun --bun`, `bun x`, `bunx`, `npx`, `ssh`, a full path to the
binary) and through quoting and escapes.

`nix`, `nix-shell` and `direnv` have too many command-line forms to parse, so
the hook over-approximates: it classifies no word as subcommand, flag value or
installable, and checks every candidate command the line could run. The line is
gated when any candidate is gated: every suffix of the words that starts at a
known program or shell, or at a computed word such as `"$TG"` or `$(...)`, which
gets the computed-program check (judged as if run alone, so
`nix develop -c gh pr merge 150 --admin` and `direnv exec . terragrunt apply`
are caught); every word with whitespace, as a command string
(`--run 'tofu apply'`); every installable-like word (`...#attr`,
`github:owner/repo`, or a bare attribute such as the `opentofu` in
`nix-shell -p opentofu`) whose attribute maps to a program (`opentofu` is
`tofu`, `google-cloud-sdk` is `gcloud`, a known program or shell name stands for
itself), run with all later words and every `--` removed
(`nix run nixpkgs#opentofu destroy -- -auto-approve` is
`tofu destroy -auto-approve`); and heredoc bodies. It also asks when a word that
is none of these mentions a gated tool (`--run 'tofu${IFS}destroy'`), and, when
no candidate is found or the line is fed by a pipe or process substitution, when
any word, attribute, body or the piped-in line does (including `opentofu` and
`google-cloud-sdk`). As a backstop for forms the candidates miss (Nix flags
between the installable and `--`, Nix expressions such as
`--expr 'with import <nixpkgs> {}; opentofu'`, package aliases such as
`gitMinimal`), it also asks when the line names a gated tool or its package
(`git` and its camel-case package variants such as `gitMinimal`, `gh`, the
Terraform family, `gcloud`, `gsutil`, `bq`) together with a changing verb
(`apply`, `destroy`, `import`, `init`, `push`, `merge`, `deploy`, `delete`,
`create`, `api`, `workflow`, `rerun` and the like; leading dashes are ignored,
so `-migrate-state` counts) anywhere in it, so
`nix develop -c git push origin feature/x` asks too. A rare harmless form may
therefore ask; the read-only forms (`nix develop --command terragrunt plan`,
`nix flake update`, `nix run nixpkgs#hello`) pass.

| Tool                              | Gated                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `terragrunt`, `tofu`, `terraform` | `apply`, `destroy`, `import`, `taint`, `untaint`, `force-unlock`, `refresh`, `test`; `state` with any subcommand but `list`, `show`, `pull`; `init -migrate-state` or `-force-copy`; `backend delete/migrate/bootstrap`; `workspace new/delete`; whatever `terragrunt exec --` runs, by these rules. Also through `run --all --`, `run-all` and `stack run`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Nx                                | the `apply` and `bootstrap-apply` targets in any form (`nx run infra:apply`, `nx apply infra`, `run-many`/`affected -t apply`); `infra:tg` when its arguments are a gated Terragrunt command (after `--` or in `--args=`); what `nx exec --` runs. Calling `.github/scripts/terragrunt-bootstrap.sh apply`, `terragrunt-local.sh` or `terragrunt-ci.sh` (unless `MODE=plan`) directly is gated the same way.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `gcloud`                          | any command with a changing verb: `create`, `delete`, `update`, `deploy`, `set`, `unset`, `enable`, `disable`, `import`, `export`, `add`, `remove`, `start`, `stop`, `execute`, `submit`, `login`, `revoke`, `activate`, `cp`, `mv`, `rm`, `rsync` and the rest of the list in the hook, and any `add-*`, `remove-*`, `set-*`, `update-*`, `create-*`, `delete-*` verb (such as `add-iam-policy-binding`). A `gcloud` command with no verb the hook knows as read-only also asks.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `gsutil`, `bq`                    | anything but `ls`, `cat`, `du`, `stat`, `hash` (`gsutil`), `ls`, `show`, `head` (`bq`), `help` and `version`; a `get` subcommand passes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `gh`                              | `gh api` with a method other than `GET`/`HEAD`, or with `-f`/`-F`/`--field`/`--raw-field`/`--input` and no method (`gh` then sends `POST`), including approving a pending deployment; `gh api graphql` with a `mutation`; `gh workflow run/enable/disable`; `gh secret set/delete`; `gh variable set/delete`; `gh repo delete/archive/unarchive/edit/rename`; `gh repo deploy-key add/delete`; `gh release create/delete/edit/upload/delete-asset`; `gh run rerun` (it can redeploy the site); `gh pr merge --admin` (it overrides the `protect-main` ruleset); a `gh alias set` whose expansion is gated, or read from stdin (`-`), and `gh alias import`. One `gh api` POST is allowed instead; see [The reviewer's issue filing](#the-reviewers-issue-filing).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `git`                             | `push` with `--force`, `--force-with-lease`, `-f` (also inside `-fu`), `--mirror`, `--delete`, `-d`, `--prune`, a `+refspec` or a `:branch` deletion, unless `--dry-run`; a `git -c alias.x='!...'` whose command is gated; a `git -c` that sets `remote.<name>.mirror` or `remote.<name>.push`; a computed `git push` argument that starts with `-` (`-f$(...)`). A computed branch (`git push -u origin "$(git branch --show-current)"`) passes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Anything else                     | a shell or `source` fed from a pipe or `/dev/stdin`, or from a process substitution when the line mentions a gated tool (the hook cannot see the commands; a heredoc or here-string is read and judged); `bash`, `sh` or `source` running one of the four repository scripts above; `xargs` (which appends words from its input) running a shell or a wrapper (`env`, `eval`, `sudo`, `nice`, `time`, `watch`, `ssh`, `direnv`, `parallel`, ...), or a gated tool, also through `bun x`/`bunx`/`npx`/`pnpm exec`, unless the line writes a read-only form in full: a Terraform-family read verb (not `init`), `nx show`, `nx format:check` or `nx run <project>:<read target>` (no `-t`/`-p` lists), a `gcloud`/`gsutil`/`bq` read verb, a `git` subcommand other than `push`, or a `gh` command other than `api` and `pr merge`; so `xargs -I{} terragrunt --working-dir {} validate`, `xargs gh pr view` and `xargs bunx eslint` pass; `xargs` whose replace string is in the program word, so the input names the program (`xargs -Ised sed apply`), when the line names a gated tool or a changing verb; `xargs` running a program the hook does not know (a tool manager's `exec`, a task runner) when the line mentions a gated tool; GNU `sed` whose script can run a command (the `e` command, as in `sed -n '1e terragrunt apply'`, a bare `e` that runs its input, the `e` flag of `s///e`, a script read with `-f`, or a script holding a variable or substitution, such as `"${n},+20p"`) when the line mentions a gated tool; the script is the `-e`/`--expression` value (long-option prefixes such as `--e` and clusters such as `-ne` included, and `--l` read as `--line-length` with its value; an `-i` suffix is not read) or else the first operand after any `--`, computed file operands do not count, the script is read command by command so an `e` inside a regex or an `s`/`y` argument does not count, and a `sed` found among an unknown wrapper's arguments (`find -exec sed ...`) is judged the same way; `sed` run by `xargs` when the line mentions a gated tool and the input can reach the script or an option (GNU `sed` reads options such as `-e` after operands): with a replace string (`-I{}`, `-J`, `-i`, `--replace`, which takes a value only after `=`; also in a group such as `-rI{}`, attached as in `-i%`, or shortened as in `--repl=@@`; a later `-L`, `-l`, `--max-lines`, or `-n`/`--max-args` with a count other than 1, turns it off in GNU xargs but not in BSD xargs, so a line with any of them after it is judged both with and without it) written in the script, the `-e` or `-f` value, or before the `--` that ends `sed`'s options at the start of a word or anywhere in a word that starts with `-` (`-n{}`, `-{}`, `--ex{}`; an `-i` or `--in-place=` backup suffix does not count), and without one unless the line gives a script and ends `sed`'s options with `--`, so `xargs -I{} sed -n {} f` and `xargs sed -n p` ask in such a line while `xargs -I{} sed -n p -- {}` and `xargs sed -n p --` pass; an `alias` whose value mentions a gated tool; the body of a function defined in the line; inline code (`python -c`, `node -e`, `bun -e`, `perl`, `awk`, `make`, ...) that mentions a gated tool; a computed program name (`$TG apply`, `terra*grunt`) with a gated tool or a changing verb in the line; a line that cannot be parsed (an unclosed quote, a `case` inside `$( )`) and mentions a gated tool. |

Never gated: `plan`, `validate`, `fmt`, `output`, `show`,
`state list|show|pull`, `infra:plan`, `infra:bootstrap-plan`, the check targets,
`bun run check`, `bun run check:all`,
`bun --bun nx affected -t fmt validate tflint trivy lint typecheck test build image`,
`bun --bun nx run-many -t fmt validate tflint trivy lint typecheck test build image`,
`gcloud` `describe`, `list`, `get-*`, `read`, `logs`, `print-*`, `gh` `view`,
`list`, `diff`, `checks`, `gh api` `GET` requests, `gh run view|list`,
`git push` to a computed branch, `gh pr create|merge` without `--admin`
(sessions merge after review by design), ordinary `git push`, and text that only
mentions a gated command (`grep 'terragrunt apply'`, a commit message, a pull
request body, a heredoc fed to `cat`).

## The reviewer's issue filing

The reviewer subagent files each out-of-scope finding as an issue in this
repository (`REVIEW.md`, "Severity"; `.claude/agents/reviewer.md`, step 6), and
the owner asked for that to happen without a prompt (#232). It is the one
command the hook answers `allow` for, in every permission mode, and only when
the reviewer subagent runs it: Claude Code puts the subagent's name in the hook
input (`agent_type`), and the hook allows the line only when that is exactly
`reviewer`. The main session, the verifier, a general subagent standing in for
the reviewer, or any other agent that writes the same line gets the prompt. A
permission rule cannot do this: a `*` in a Bash rule matches any text, and the
docs do not say whether an allow rule overrides a hook's `ask`.

The hook checks the raw line for this shape before it parses the shell, with its
own strict word splitter (`isIssueFiling` in the hook):

- one plain command: outside quotes only letters, digits, `_ . / : = , + % @ -`
  and backslash escapes (a word may not start with `=`); single-quoted text may
  hold anything, newlines included; double-quoted text anything but `$`,
  backticks and `!`. So no `;`, `&&`, `|`, `&`, redirect, subshell, `$(...)`,
  variable, glob, `~`, `#` or second line, and no `VAR=value` or wrapper before
  the program;
- the program `gh` and the subcommand `api`, with nothing between them;
- exactly one endpoint, `repos/matabar/matabar/issues` (no leading `/`, no
  query, no full URL, no other repository or path);
- the method `POST` (`-X POST`, `--method POST`, `-XPOST`, `--method=POST`, each
  time it is given), or none, since fields make `gh` send `POST`;
- a `title` field, and only `title` and `body` fields (the reviewer sets no
  labels), written as `-f`/`--raw-field` or `-F`/`--field` (separate or
  `--name=` values); a `-F` value may not start with `@`, which reads a file or
  stdin;
- besides those only `--silent`. Not `--jq`/`-q`: `gh` gives its jq expression
  the environment (`$ENV`), so it could print the session's tokens.

Anything else, including `--jq`, `--input`, `-H`, `--hostname`, `--paginate`, a
second or other `-X`, `-X=POST`, a lower-case method, grouped short flags and
`--`, fails the check. The line then goes through the analysis below like any
other, which asks for every `gh api` write; a gap in the check can only make the
hook ask, never let another command through. The cases are in the test file (the
`P` cases and the gated cases around them).

## Behaviour per permission mode

In a session where the prompt may not reach the owner (Remote Control, the
desktop app, an unknown entry point; see "Under Remote Control"), the hook
answers `deny` in every mode. Elsewhere:

| Mode                             | What happens to a gated command                                                                                                                                                                                                                                                                                                                             |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `default`, `acceptEdits`, `plan` | The hook answers `ask`: the permission prompt shows the reason and the owner decides.                                                                                                                                                                                                                                                                       |
| `auto`                           | The hook answers `ask`. The docs say a hook's `ask` goes to the prompt and the auto-mode classifier does not decide it.                                                                                                                                                                                                                                     |
| `bypassPermissions`, `dontAsk`   | The hook answers `deny` with the reason. `dontAsk` turns every prompt into a refusal, and the docs do not promise a prompt for a hook's `ask` under `bypassPermissions`, so the hook refuses instead of relying on one. The reason says to switch to a mode that prompts, or, where the prompt may not reach the owner, to run the command from a terminal. |
| `claude -p` (non-interactive)    | An `ask` nobody can answer is refused; Claude reads the reason.                                                                                                                                                                                                                                                                                             |

The reviewer subagent's issue filing is the exception: the hook answers `allow`
for it in every mode. Subagents run the same hooks. Deny and ask permission
rules still apply on top of the hook. The docs do not say whether a matching
allow rule (in any settings file) overrides a hook's `ask`, so the repository
adds none for gated commands and the owner should not either.

**Fails safe.** The settings entry has `"onFailure": "block"` (Claude Code
2.1.295 or later): if the hook crashes, times out (10 seconds) or cannot start
(no Bun and no Nix, or Nix with flakes turned off), the `Bash` call is blocked.
The hook starts through `.github/scripts/dev-shell.sh --block`: inside the dev
shell it runs Bun directly; outside it, it runs Bun in the dev shell's saved
environment, which adds about 0.1 s. While the launcher builds that environment
for the first time (a fresh clone), it blocks the call with exit 2 and a message
to retry; the build runs in the background, outlives the hook, and the gate
works again once it ends, so a cold or garbage-collected Nix store no longer
blocks every call ([Hooks](../development/ai-agents.md#hooks), "Launcher"). The
launcher never runs a command without the gate: it runs the gate on the previous
build or not at all. Unreadable input blocks; an error in the hook's own
analysis blocks a command that mentions a gated tool and lets others through.
The hook acts only in a session whose project or working directory is a checkout
of this repository; the hook script itself uses no network and answers in about
10 ms (the launcher may download the shell in the background on a cold call, as
above).

## Decision log

The hook keeps a local record of what it decided, so a run can be checked
afterwards from the repository side: whether the gate ran, what it answered, in
which permission mode, and how the session was started (#523). Every `ask`,
`deny` and `allow` it answers, and every call it blocks with exit 2 (`block`:
unreadable input, or an error in its analysis of a command that mentions a gated
tool), appends one JSON line to `.claude/logs/approval-gate.jsonl` in the
checkout the session works in (the project directory's checkout, else the
working directory's; a worktree has its own). A command the hook does not gate
writes nothing.

- **Local and gitignored**: `.gitignore` lists `.claude/logs/`, so the log is
  never committed. The file is created owner-only (`0600`, its directory
  `0700`), grows by one short line per gated command, and is never rotated or
  sent anywhere; delete it whenever you like.
- **What a line holds**: `time` (UTC, ISO 8601), `decision` (`ask`, `deny`,
  `allow` or `block`), `reason` (a fixed word for why: `gated`, `unparsed`,
  `reviewer-issue`, `unreadable-input` or `analysis-error`; not the reason text
  the hook gave, which quotes the command), `input` (every field of the hook
  input except `tool_input`: `session_id`, `transcript_path`, `cwd`,
  `permission_mode`, `hook_event_name`, `tool_name`, `tool_use_id`, and
  `agent_id` and `agent_type` inside a subagent; `null` when the input could not
  be read), `command_sha256` and `command_length` (the SHA-256 and length of the
  Bash command, not the command itself), and `env`, the values of an explicit
  allowlist of environment variables that tell how the session was started
  (`LOG_ENV` in the hook: `CLAUDE_CODE_ENTRYPOINT`, `CLAUDE_CODE_REMOTE`,
  `CLAUDE_CODE_SESSION_ID`, `CLAUDE_PROJECT_DIR`, `TERM_PROGRAM` and the like),
  never the whole environment.
- **No secrets**: neither the command nor any text that quotes it (the reason
  shown in the prompt, an error message) is logged, because a gated command can
  carry a secret in more shapes than any pattern catches
  (`gh secret set X -b <value>`, a value piped into `gcloud secrets`, a URL with
  a password). The session transcript (`input.transcript_path`) already holds
  the command and the reason under `input.tool_use_id`, and `command_sha256`
  ties the line to it. No environment variable outside the allowlist is read
  into the log, and none on it holds a token.
- **Never changes a decision**: a failure to build or write the line (a
  read-only checkout, a full disk) is reported on the hook's stderr and the
  answer stands; a command the hook does not gate is never affected.

To read it after a run, from the checkout's root:

```bash
tail -n 5 .claude/logs/approval-gate.jsonl | jq '{time, decision, mode: .input.permission_mode, entry: .env.CLAUDE_CODE_ENTRYPOINT, tool_use_id: .input.tool_use_id}'
```

A line shows what the hook answered, not what happened next: an `ask` line
followed by the command running means the permission prompt was answered or
resolved by something; the session's transcript (`input.transcript_path`)
records the command and that permission decision under the line's
`input.tool_use_id`.

## Known bypasses

The gate is a guardrail against an agent running a changing command by mistake,
not a sandbox. It does not see:

- scripts, Makefiles, package scripts, aliases and shell functions defined
  outside the command, and programs the agent wrote and runs (`bash deploy.sh`,
  `bun run x.ts`): it reads only the command line;
- a variable set in an earlier `Bash` call or in the shell profile when the line
  has no gated tool name or changing verb (`"$X" "$Y"`);
- encoded or generated commands that do not go through a pipe into a shell (for
  example written to a file first and then run);
- commands run outside the `Bash` tool: the owner's own terminal, the desktop
  app's terminal panel, MCP tools, a cloud session;
- a `claude` session the owner started in a terminal and then opened to Remote
  Control (`/remote-control`), if Claude Code sets no `CLAUDE_CODE_BRIDGE_*`
  variable there: its entry point is `cli`, so the hook asks, and the prompt
  could be answered remotely. Do not open a terminal session to Remote Control
  while it may run a gated command;
- input fed to a shell through another file descriptor (`exec 3< <(...)` then
  `bash <&3`);
- a wrapper the hook does not know (a tool manager's `exec`, a task runner): it
  is not parsed; its arguments are scanned for a known program, which is judged
  as if run alone (so `unknownwrapper exec -- terragrunt apply` asks and
  `... terragrunt plan` passes), and only when xargs feeds the wrapper does any
  gated tool named in the line ask
  (`echo 'terragrunt apply' | xargs unknownwrapper exec --`); a wrapper that
  hides the tool's name (a task defined in a file) passes;
- a `sed` script that runs a command without the line naming a gated tool: a
  script file (`-f`) or a script in a variable set elsewhere, a script or `-e`
  option that `xargs` reads from a file, or a bare `e` reading its commands from
  a file named in the line;
- a `gcloud`, `gsutil` or `bq` verb missing from its lists, when the command
  also holds a read-only verb (such as a resource named `list`);
- changes made through an API with another client (`curl` with a token);
- edits to what runs the gate itself: `.claude/settings.json`, `.claude/hooks/`,
  `.github/scripts/dev-shell.sh` and the environment it loads from `.dev-shell/`
  (gitignored, so such an edit shows in no diff);
- for the reviewer's issue filing, the host and token `gh` takes from outside
  the line (`GH_HOST` or `GH_ENTERPRISE_TOKEN` in the session's environment, the
  `gh` configuration) and a `gh` earlier on the `PATH` than the real one; and
  any agent named exactly `reviewer` (a user-level or plugin agent of that name,
  or a session started with `--agent reviewer`), which the hook cannot tell from
  the checked-in one. A reviewer steered by text it read in a pull request can
  still file an issue with that text; the issue is public and can be closed.

The backstops stay the owner's own credentials and IAM, branch protection on
`main` and review (CI applies only what merged), and Deploy's refusal of a plan
that destroys or replaces anything.

## Lessons

Mistakes seen while teaching the hook new wrappers, kept so they are not made
twice:

- A new wrapper (`nix`, `nix-shell`, `direnv`) was taught to the approval gate
  by parsing its usual forms, and five review rounds of #158 found bypasses. For
  a wrapper with many forms, check every command it could run plus a
  tool-and-verb backstop, and test flags after the installable, expressions and
  package-name aliases.
- #199 missed `xargs` option forms twice (a bare `--replace`, then `-rI{}`,
  `-i%` and `--repl=`). Parse a wrapper's options as its own getopt does
  (grouped short options, attached and optional values, long-option prefixes)
  and test each form.
- #509 first read a Remote Control run of a gated command as the owner's
  approval of the gate's ordinary prompt, and #522 wrote that into these pages.
  The #509 check disproved it: the command ran and no prompt was shown to the
  owner. An agent never sees a prompt or its answer, so it cannot tell from the
  outcome that the gate held. Report "it ran" as a possible gate gap and ask the
  owner whether a prompt was shown and answered. The records on the Mac showed
  the prompt answered from the Remote Control side (#524), so the hook now
  refuses gated commands there; a hook's `ask` is only as good as the place its
  prompt is answered.

## Testing the hook

There is no Nx target for hook scripts. The cases live in
`.claude/hooks/approval-gate.test.ts` (each command is piped into the hook as
Claude Code's input; none is run). Run them from the repository root (Bun skips
dot-directories unless given the path):

```bash
bun test ./.claude/hooks/approval-gate.test.ts
```

The tests run the hook in throwaway checkouts under the system temporary
directory, deleted afterwards, so they never write to your own decision log.

One command by hand (no output means "no decision"). The hook reads
`CLAUDE_CODE_ENTRYPOINT`, which a plain shell does not set, so set it to `cli`
to see what a terminal `claude` session gets (without it the hook answers
`deny`):

```bash
echo '{"cwd":"'"$PWD"'","tool_name":"Bash","permission_mode":"default","tool_input":{"command":"bun --bun nx run infra:bootstrap-apply"}}' | CLAUDE_CODE_ENTRYPOINT=cli bun .claude/hooks/approval-gate.ts
```

A change to the hook or to the gated set adds its cases to that file (at least
15 gated and 15 allowed stay in it; `P` cases are the issue filing, which the
hook allows), runs it, and puts the summary in the pull request.
