# GitHub repositories

`infra/live/prod/github/repos` uses the `integrations/github` provider (and
`Mastercard/restapi` for one setting, below). The token is the `GITHUB_TOKEN`
environment variable. In CI it is an installation token of one of two GitHub
Apps, minted for this repository only: the plan App for the drift and Deploy
plans (pull request and branch plans get no GitHub token and leave this unit
out), the apply App for the Deploy apply (see GitHub Apps in
[Outside code](outside-code.md)). An App token cannot create a repository under
a personal account; none is needed, since the unit imports the one that holds
this code. The token is not a Terraform variable and is not written to state.

The unit's `exclude` leaves it out of `plan` and `apply` only when
`GITHUB_TOKEN` is empty. `init -backend=false` and `validate` need no token, so
the `validate` check of the PR checks (`infra:validate`) covers the module, its
two providers and its `.terraform.lock.hcl` on every pull request that affects
`infra`, without credentials
([#233](https://github.com/matabar/matabar/issues/233)). The first plan of a
GitHub change is still the Deploy plan on `main`.

The unit imports `matabar/matabar` (public, so rulesets work on GitHub Free).

Dependabot vulnerability alerts for `matabar` are a
`github_repository_vulnerability_alerts` resource with `enabled = true`. An
import block adopts the alerts already present on the repository. The deprecated
`vulnerability_alerts` argument is not set on `github_repository`.

Security and Actions settings, adopted with their live values and `import`
blocks ([#100](https://github.com/matabar/matabar/issues/100)):

- `security_and_analysis` on `github_repository`: secret scanning and push
  protection on (GitHub's defaults for a public repository). Advanced Security
  cannot be set on a public repository.
- `github_repository_dependabot_security_updates`: off
  (`dependabot_security_updates`); vulnerability alerts stay on.
- `github_actions_repository_permissions`: Actions on, all actions allowed, SHA
  pinning not enforced by GitHub (AGENTS.md requires full-SHA pins in review).
  Switching to "selected" actions without listing every action in use would
  break every workflow.
- `github_workflow_repository_permissions`: the workflow `GITHUB_TOKEN` is
  read-only by default and cannot approve pull requests.
- `squash_merge_commit_message` is `COMMIT_MESSAGES` (the default, now in code).
- Labels `ci`, `dependencies`, `home` and `infra` (`issue_labels`,
  `github_issue_label`). Dependabot only applies labels that exist, and
  `.github/dependabot.yml` uses all four. GitHub's default labels
  (`accessibility`, `bug` and the rest) are left unmanaged.

Private vulnerability reporting is on
([#202](https://github.com/matabar/matabar/issues/202)): it is the `Contact` of
the site's `security.txt`
([#194](https://github.com/matabar/matabar/issues/194)), which names no mailbox.
No `integrations/github` release manages it (6.13.0 has no argument or resource
for it), so a `restapi_object` of the `Mastercard/restapi` provider (pinned to
3.0.0, used for nothing else) sets it through the REST API: `PUT`
`/repos/matabar/matabar/private-vulnerability-reporting` turns it on, `GET`
reads `{"enabled": ...}`, so the drift plan shows a change if it is turned off
by hand, and `DELETE` turns it off on destroy. The unit's generated provider
block points the provider at `https://api.github.com` only, and Terragrunt hands
it the same `GITHUB_TOKEN` as `REST_API_BEARER`, for OpenTofu commands only, so
the token is still not a Terraform variable and is not written to state or a
plan. It needs no App permission beyond Administration, which both Apps hold.
When a provider release ships
`github_repository_private_vulnerability_reporting`
([integrations/terraform-provider-github#2969](https://github.com/integrations/terraform-provider-github/pull/2969)),
the setting moves to it and the `restapi` provider is removed
([#222](https://github.com/matabar/matabar/issues/222)).

Not managed by provider 6.13.0, so recorded here instead: secret scanning
non-provider patterns (off; the argument exists but the provider neither sends
nor reads it) and validity checks (off). Change them only together with a
provider version that manages them.

`main` requires a pull request, linear history (squash merges only, so the pull
request title is the commit subject), and rejects force pushes. It also requires
the single status check `ci`, the aggregate job of the PR checks workflow. It
always runs and fails if any project job failed or was cancelled, so adding a
project never changes the ruleset. The production environment has no required
reviewer (#241; Deploy refuses a plan that destroys or replaces anything
instead, see [Plan, deploy and drift](plan-deploy-drift.md)), and deployments to
it are limited to the protected default branch.

Auto-merge is on (`allow_auto_merge`,
[#224](https://github.com/matabar/matabar/issues/224)): after the reviewer
approves a head, the author arms it, pinned to that head, and GitHub
squash-merges once `ci` is green and the branch is up to date with `main` (the
ruleset's strict status check policy). It stands in for the merge queue, which
GitHub offers only to repositories owned by an organization; `matabar/matabar`
belongs to a personal account, so a `merge_queue` rule cannot be added (owner
decision, 2026-12-04). The agent rules for arming and disarming it are in
`AGENTS.md`, Workflow & Git, "Review and merge flow".

The `github-plan` environment holds the plan App's key (see GitHub Apps in
[Outside code](outside-code.md)). It has no reviewers, and only protected
branches (that is `main`) may use it, so the drift and Deploy plans can read the
key and a pull request branch cannot.

The `dev-shell-env` environment holds the `matabar-dev-shell` App's key, in the
same way: no reviewers, protected branches only. Its one reader is the `commit`
job of `dev-shell-env-commit.yml`, which runs on `workflow_run` from `main`
([CI dev shell](../development/nx-and-checks.md#ci-dev-shell)). That App has
Contents write only and is not used by this unit.

Migration from the two-repository layout: the former `personal-infra` and
`matabar.online` resources (repositories, alerts, rulesets, environment) were
forgotten from state with `removed` blocks (`destroy = false`), then the old
repositories were deleted by hand (2026-11-27). The blocks are gone now. Do not
recreate those repositories or reuse their resource addresses.

App permissions (repository permissions; Metadata read comes with every App).
Each line is what the unit manages and the endpoints it calls:

| Permission     | Plan App | Apply App | Used for                                                                                                                                                                                                                         |
| -------------- | -------- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Administration | write    | write     | repository settings (including `security_and_analysis`), vulnerability alerts, private vulnerability reporting, Dependabot security updates, the ruleset, Actions and workflow permissions, creating or updating the environment |
| Actions        | read     | read      | reading the environment and its branch policy                                                                                                                                                                                    |
| Variables      | read     | write     | the Actions variables ([#107](https://github.com/matabar/matabar/pull/107))                                                                                                                                                      |
| Issues         | read     | write     | the labels ([#108](https://github.com/matabar/matabar/pull/108))                                                                                                                                                                 |

Nothing else: no Contents, Environments, Secrets or Workflows permission, and no
webhook. The plan App needs Administration **write** although it never writes:
GitHub returns a repository's merge settings (and `security_and_analysis`) only
to a token with admin or push access, and with Administration read every plan
proposed to set `allow_squash_merge`, `delete_branch_on_merge` and the merge
commit messages again (owner decision, 2026-12-03). That is why its key lives in
the `github-plan` environment and pull request plans get no GitHub token.

**Actions variables.** The six `WIF_*` repository variables and the GitHub Apps'
client IDs (`GH_PLAN_APP_CLIENT_ID`, `GH_APPLY_APP_CLIENT_ID`,
`DEV_SHELL_APP_CLIENT_ID`; public, written in the unit) are
`github_actions_variable` resources (`actions_variables` in the unit). The first
eight were set with `gh variable set` and were adopted with `import` blocks that
the unit generates into `imports.tf`
([#100](https://github.com/matabar/matabar/issues/100)); `imported_variables`
lists them, and a variable added since is created by the apply. The values are
built from `infra/live/prod/env.hcl`: `project_number`, the pool
`github-actions`, the providers `github-plan`, `github-apply` and
`github-deploy`, and the service account addresses. The module checks their
shape (a full provider name, a service account email). They are CI's own
credentials: a wrong value makes every plan and apply fail to authenticate, and
CI cannot then repair it. Fix such a value with a local apply of this unit (see
[Bootstrap and cutover](bootstrap.md)).
