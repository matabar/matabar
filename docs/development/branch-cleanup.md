# Branch cleanup

Leftover branches are deleted by the `Branch cleanup` workflow
(`.github/workflows/branch-cleanup.yml`), so nobody deletes them by hand. Cloud
agent sessions cannot delete remote branches, and `delete_branch_on_merge` (see
[GitHub repositories](../infrastructure/github-repositories.md)) only covers
merged pull requests; this covers the rest
([#214](https://github.com/matabar/matabar/issues/214)).

## What is deleted

The `cleanup` job runs every hour (minute 23) and on a manual dispatch from
`main`. Its script, `.github/scripts/delete-leftover-branches.sh`, keeps:

- the default branch and every protected branch;
- every branch that is the head or the base of an open pull request, so stacked
  pull requests keep their base.

Every other branch is deleted when either holds:

- it still points at the head commit of a closed or merged pull request from
  this repository (a branch pushed again after the pull request closed falls to
  the idle rule instead);
- it has had no push and no commit for 24 hours (`MIN_IDLE_HOURS`): the newer of
  its last push, from the repository activity API, and its head commit date.

Before each deletion the script checks again that the branch has not moved and
that no open pull request uses it. A branch you want to keep longer than a day
without a pull request needs an open (draft) pull request.

## Log and restore

Each run logs every branch it kept or deleted, with the reason, and lists the
deletions with their commit in the job summary. To restore one, push that commit
back: `git push origin <sha>:refs/heads/<name>`. A dispatch with `dry_run`
checked only logs what it would delete.

## Who can reach it

The job uses `GITHUB_TOKEN` with `contents: write` and `pull-requests: read`
only. It has no pull request trigger, so a fork pull request cannot start it; a
scheduled run uses the workflow file on `main`, and the job refuses a dispatch
from any other branch, which would otherwise run that branch's script with the
write token. Branch names are passed to the API encoded and never run.

No published action fits: the ones available judge age by commit date in whole
days and do not delete the branch of a closed pull request, so the rule lives in
the script (`AGENTS.md`, "Use published actions").
