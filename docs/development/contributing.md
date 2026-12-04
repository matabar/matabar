# Contributing

The rules are in [AGENTS.md](../../AGENTS.md); this page says where to find each
one, in the order a change goes.

- **Intent**: a non-trivial change starts from a GitHub issue opened with the
  **Change request (intent)** form. The pull request closes it with
  `Closes #<n>`. See "Intent lives in GitHub issues" under Planning & Strategy.
- **Branch**: a [Conventional Branch](https://conventionalbranch.org/) name
  (`<type>/<description>`, for example `feature/add-login-page`), one concern
  per pull request, never `main`. See "Branching" under Workflow & Git. Leftover
  branches are deleted automatically; see [Branch cleanup](branch-cleanup.md).
- **Commits and title**: Conventional Commits with one stable scope per project;
  the pull request title becomes the commit subject, because pull requests are
  squash-merged only. See "Commits" and "Commit scopes".
- **Pull request**: the
  [pull request template](../../.github/pull_request_template.md) holds the
  plan, and its Verification section holds the output of the
  [local checks](nx-and-checks.md#run-the-checks-locally). See "The plan lives
  in the pull request body" under Planning & Strategy.
- **Review and merge**: reviewed against [REVIEW.md](../../REVIEW.md) by a
  person or an agent that did not write the change, then squash-merged on
  `approve` and a green `ci`. See "Review and merge flow" under Workflow & Git.
- **Style**: the Google style guides, enforced by the check targets. See "Style
  guides" under Code Style & Conventions.
- **Documentation**: the guides live under `docs/` (see the
  [documentation index](../index.md)). Update the page of the project you
  change. See "Documentation" under Code Style & Conventions.
