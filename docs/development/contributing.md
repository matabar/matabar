# Contributing

- **Intent**: every non-trivial change starts from a GitHub issue, the source of
  truth for its intent. Open it with the **Change request (intent)** form
  (Problem, Proposed outcome, Affected users and systems, Constraints, Open
  questions). The owner accepts it with a comment or rejects it by closing it as
  not planned. The pull request that implements it says `Closes #<n>` in its
  body. No `intent.md` or `spec.md` files are committed.
- **Pull requests**: the
  [pull request template](../../.github/pull_request_template.md) is where the
  plan lives: the `Closes #<n>` link, then Files that change, Order of work,
  Risks and Proof, then Verification with the literal output of the local checks
  (see [Nx and pull request checks](nx-and-checks.md#run-the-checks-locally)).
  Update the plan in the body when the work departs from it, so a reviewer can
  check the diff against it. The rule is in [AGENTS.md](../../AGENTS.md)
  (Planning & Strategy).
- **Review**: every pull request is reviewed against
  [REVIEW.md](../../REVIEW.md) (intent and plan, one concern, bugs, security,
  the `AGENTS.md` rules), by a person or an agent that did not write the change.
  The review returns a verdict and findings with file and line. The flow is:
  implement, run the [`verifier`](../../.claude/agents/verifier.md) subagent
  (re-runs the Verification checks and compares), run the
  [`reviewer`](../../.claude/agents/reviewer.md) subagent, then squash-merge on
  `approve` and a green `ci`.
- **Branches**: work on a short lowercase kebab-case branch with no prefix (for
  example `branch-name-check`; Claude Code cloud sessions use `claude/<name>`);
  never commit directly to `main`. Commit messages and pull request titles
  follow Conventional Commits with Google's description practice (see
  [AGENTS.md](../../AGENTS.md#workflow--git), "Commits"). One concern per pull
  request. Stack dependent work on the previous branch.
- **Commits**: Conventional Commits. The scope is optional; if present it is one
  of `infra`, `home`, `ui`, `auth`, `ci`, `deps`, `repo`, or a new `apps/<name>`
  or `packages/<name>` directory name. The full list is in
  [AGENTS.md](../../AGENTS.md) and is enforced on the pull request title by the
  `title` job of the PR checks workflow, which feeds `ci`. Pull requests are
  squash-merged only, so the title becomes the commit subject on `main`.
- **Style**: code and docs follow the
  [Google style guides](https://google.github.io/styleguide/) that apply here,
  enforced by the check targets (for shell scripts, ShellCheck and shfmt, and
  for Markdown markdownlint-cli2 and Prettier, in the `repo` project; for
  TypeScript and CSS, Prettier and ESLint). Which guide covers which files, and
  the rules no tool checks, are in [AGENTS.md](../../AGENTS.md) (Style guides).
- **Documentation**: the guides live under `docs/` (see the
  [documentation index](../index.md)) and each project keeps a short README that
  links into them. Update the page of the project you change, and keep the root
  `README.md` and `AGENTS.md` in sync.
