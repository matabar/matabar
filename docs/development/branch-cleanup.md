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
  this repository and was not pushed after the pull request closed (a branch
  pushed again after the close, even at the same commit, falls to the idle rule
  instead);
- it has had no push and no commit for 24 hours (`MIN_IDLE_HOURS`): the newer of
  its last push, from the repository activity API, and its head commit date. A
  branch just pushed at an old commit (a new branch cut from an older `main`)
  relies on the activity API for its push time.

Before each deletion the script checks again that the branch has not moved and
that no open pull request uses it, and it deletes with a `git push` that carries
a lease on the commit it saw, so a push that moves the branch during the run is
not lost. A pull request opened in the moment between that check and the push is
not caught; the log keeps the commit for a restore. Any failed API call or
rejected push fails the run before it deletes anything it could not check; the
next hour tries again. A branch you want to keep longer than a day without a
pull request needs an open (draft) pull request.

## Local branches

The workflow deletes remote branches only. A clone's `fetch.prune` drops the
remote-tracking ref, and the local branch left behind is deleted by
`.github/scripts/prune-gone-branches.sh`, run by the dev shell and the Lefthook
`post-merge` and `post-checkout` hooks ([Git hooks](git-hook.md)).

## Log and restore

Each run logs every branch it kept or deleted, with the reason, and lists the
deletions with their commit in the job summary. To restore one, push that commit
back: `git push origin <sha>:refs/heads/<name>`. The push counts as activity, so
a restored branch is kept for the idle window (24 hours); open or reopen its
pull request within that window to keep it longer. A dispatch with `dry_run`
checked only logs what it would delete.

## Who can reach it

The job uses `GITHUB_TOKEN` with `contents: write` and `pull-requests: read`
only. It has no pull request trigger, so a fork pull request cannot start it; a
scheduled run uses the workflow file on `main`. The job also skips a dispatch
from any other branch, which guards against a mistaken dispatch only: the check
is read from that branch's own workflow file, and only people with write access
can push or dispatch anyway. The checkout keeps no credentials. Before any
repository step, the token also reaches the Nix installer while the job loads
the dev shell, and is dropped from Nix's configuration right after
([Workflow rules](nx-and-checks.md#workflow-rules), "Tools"); after that it
reaches Git only for the deletion push, through `gh auth git-credential`. Branch
names are passed as data (encoded in API paths) and never run.

No published action fits: the ones available judge age by commit date in whole
days and do not delete the branch of a closed pull request, so the rule lives in
the script ([Nx and pull request checks](nx-and-checks.md#workflow-rules), "Use
published actions").
