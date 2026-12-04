# Approval gate

Locally, nothing stops a Claude Code session from running a changing command
except the permission prompt, and a permission rule or a permissive mode can
skip that. The `approval-gate.ts` hook (`.claude/hooks/`, registered for the
`Bash` tool in `.claude/settings.json`) puts the commands below behind the
owner's explicit approval. In CI the gate stays the `production` environment
approval (see [Plan, deploy and drift](plan-deploy-drift.md)).

**Approval route.** The hook pauses the command and Claude Code shows its
permission prompt (marked `[settings]`) with the reason. The owner reads the
command and approves it once, or says no. Approve only a command you mean to run
now; do not add an allow rule for a gated command. Where no prompt can be shown,
the hook refuses the command with the same reason: run it yourself in a terminal
(for example `bun --bun nx run infra:bootstrap-apply` from `infra/`), or switch
the session to a mode that prompts and let the agent retry.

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

| Tool                              | Gated                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `terragrunt`, `tofu`, `terraform` | `apply`, `destroy`, `import`, `taint`, `untaint`, `force-unlock`, `refresh`, `test`; `state` with any subcommand but `list`, `show`, `pull`; `init -migrate-state` or `-force-copy`; `backend delete/migrate/bootstrap`; `workspace new/delete`; whatever `terragrunt exec --` runs, by these rules. Also through `run --all --`, `run-all` and `stack run`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Nx                                | the `apply` and `bootstrap-apply` targets in any form (`nx run infra:apply`, `nx apply infra`, `run-many`/`affected -t apply`); `infra:tg` when its arguments are a gated Terragrunt command (after `--` or in `--args=`); what `nx exec --` runs. Calling `.github/scripts/terragrunt-bootstrap.sh apply`, `terragrunt-local.sh` or `terragrunt-ci.sh` (unless `MODE=plan`) directly is gated the same way.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `gcloud`                          | any command with a changing verb: `create`, `delete`, `update`, `deploy`, `set`, `unset`, `enable`, `disable`, `import`, `export`, `add`, `remove`, `start`, `stop`, `execute`, `submit`, `login`, `revoke`, `activate`, `cp`, `mv`, `rm`, `rsync` and the rest of the list in the hook, and any `add-*`, `remove-*`, `set-*`, `update-*`, `create-*`, `delete-*` verb (such as `add-iam-policy-binding`). A `gcloud` command with no verb the hook knows as read-only also asks.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `gsutil`, `bq`                    | anything but `ls`, `cat`, `du`, `stat`, `hash` (`gsutil`), `ls`, `show`, `head` (`bq`), `help` and `version`; a `get` subcommand passes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `gh`                              | `gh api` with a method other than `GET`/`HEAD`, or with `-f`/`-F`/`--field`/`--raw-field`/`--input` and no method (`gh` then sends `POST`), including approving a pending deployment; `gh api graphql` with a `mutation`; `gh workflow run/enable/disable`; `gh secret set/delete`; `gh variable set/delete`; `gh repo delete/archive/unarchive/edit/rename`; `gh repo deploy-key add/delete`; `gh release create/delete/edit/upload/delete-asset`; `gh run rerun` (it can redeploy the site); `gh pr merge --admin` (it overrides the `protect-main` ruleset); a `gh alias set` whose expansion is gated, or read from stdin (`-`), and `gh alias import`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `git`                             | `push` with `--force`, `--force-with-lease`, `-f` (also inside `-fu`), `--mirror`, `--delete`, `-d`, `--prune`, a `+refspec` or a `:branch` deletion, unless `--dry-run`; a `git -c alias.x='!...'` whose command is gated; a `git -c` that sets `remote.<name>.mirror` or `remote.<name>.push`; a computed `git push` argument that starts with `-` (`-f$(...)`). A computed branch (`git push -u origin "$(git branch --show-current)"`) passes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Anything else                     | a shell or `source` fed from a pipe or `/dev/stdin`, or from a process substitution when the line mentions a gated tool (the hook cannot see the commands; a heredoc or here-string is read and judged); `bash`, `sh` or `source` running one of the three repository scripts above; `xargs` (which appends words from its input) running a shell or a wrapper (`env`, `eval`, `sudo`, `nice`, `time`, `watch`, `ssh`, `direnv`, `parallel`, ...), or a gated tool, also through `bun x`/`bunx`/`npx`/`pnpm exec`, unless the line writes a read-only form in full: a Terraform-family read verb (not `init`), `nx show`, `nx format:check` or `nx run <project>:<read target>` (no `-t`/`-p` lists), a `gcloud`/`gsutil`/`bq` read verb, a `git` subcommand other than `push`, or a `gh` command other than `api` and `pr merge`; so `xargs -I{} terragrunt --working-dir {} validate`, `xargs gh pr view` and `xargs bunx eslint` pass; `xargs` running a program the hook does not know (a tool manager's `exec`, a task runner) when the line mentions a gated tool; GNU `sed` whose script can run a command (the `e` command, as in `sed -n '1e terragrunt apply'`, a bare `e` that runs its input, the `e` flag of `s///e`, a script read with `-f`, or a script holding a variable or substitution, such as `"${n},+20p"`) when the line mentions a gated tool; the script is the `-e`/`--expression` value (long-option prefixes such as `--e` and clusters such as `-ne` included; an `-i` suffix is not read) or else the first operand after any `--`, computed file operands do not count, the script is read command by command so an `e` inside a regex or an `s`/`y` argument does not count, and a `sed` found among an unknown wrapper's arguments (`find -exec sed ...`) is judged the same way; an `alias` whose value mentions a gated tool; the body of a function defined in the line; inline code (`python -c`, `node -e`, `bun -e`, `perl`, `awk`, `make`, ...) that mentions a gated tool; a computed program name (`$TG apply`, `terra*grunt`) with a gated tool or a changing verb in the line; a line that cannot be parsed (an unclosed quote, a `case` inside `$( )`) and mentions a gated tool. |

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

## Behaviour per permission mode

| Mode                             | What happens to a gated command                                                                                                                                                                                         |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `default`, `acceptEdits`, `plan` | The hook answers `ask`: the permission prompt shows the reason and the owner decides.                                                                                                                                   |
| `auto`                           | The hook answers `ask`. The docs say a hook's `ask` goes to the prompt and the auto-mode classifier does not decide it.                                                                                                 |
| `bypassPermissions`, `dontAsk`   | The hook answers `deny` with the reason. `dontAsk` turns every prompt into a refusal, and the docs do not promise a prompt for a hook's `ask` under `bypassPermissions`, so the hook refuses instead of relying on one. |
| `claude -p` (non-interactive)    | An `ask` nobody can answer is refused; Claude reads the reason.                                                                                                                                                         |

Subagents run the same hooks. Deny and ask permission rules still apply on top
of the hook. The docs do not say whether a matching allow rule (in any settings
file) overrides a hook's `ask`, so the repository adds none for gated commands
and the owner should not either.

**Fails safe.** The settings entry has `"onFailure": "block"` (Claude Code
2.1.295 or later): if the hook crashes, times out (10 seconds) or cannot start
(no Bun and no Nix, or Nix with flakes turned off), the `Bash` call is blocked.
The hook starts through `.github/scripts/dev-shell.sh`: inside the dev shell it
runs Bun directly; outside it, it enters `nix develop` first, which adds about
0.2 s (about 1 s on the first call after tracked files change). After a fresh
clone or a `flake.lock` bump, building the shell can outlast the timeout and
block that call, so run `nix develop` once first. Unreadable input blocks; an
error in the hook's own analysis blocks a command that mentions a gated tool and
lets others through. The hook acts only in a session whose project or working
directory is a checkout of this repository; the hook script itself uses no
network and answers in about 10 ms (the launcher's `nix develop` may download
the shell on a cold call, as above).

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
  script file (`-f`) or a script in a variable set elsewhere, or a bare `e`
  reading its commands from a file named in the line;
- a `gcloud`, `gsutil` or `bq` verb missing from its lists, when the command
  also holds a read-only verb (such as a resource named `list`);
- changes made through an API with another client (`curl` with a token).

The backstops stay the owner's own credentials and IAM, the `production`
environment approval for CI applies, branch protection on `main`, and review.

## Testing the hook

There is no Nx target for hook scripts. The cases live in
`.claude/hooks/approval-gate.test.ts` (each command is piped into the hook as
Claude Code's input; none is run). Run them from the repository root (Bun skips
dot-directories unless given the path):

```bash
bun test ./.claude/hooks/approval-gate.test.ts
```

One command by hand (no output means "no decision"):

```bash
echo '{"cwd":"'"$PWD"'","tool_name":"Bash","permission_mode":"default","tool_input":{"command":"bun --bun nx run infra:bootstrap-apply"}}' | bun .claude/hooks/approval-gate.ts
```

A change to the hook or to the gated set adds its cases to that file (at least
15 gated and 15 allowed stay in it), runs it, and puts the summary in the pull
request.
