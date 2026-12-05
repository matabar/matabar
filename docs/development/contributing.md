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
  person or an agent that did not write the change; on `approve` of the exact
  head, auto-merge is turned on and GitHub squash-merges once `ci` is green on
  an up-to-date branch (where GitHub's GraphQL API is unavailable, it is merged
  by hand with the same head pin instead; the merge queue needs an
  organization-owned repository, so it is not used). See "Review and merge flow"
  under Workflow & Git.
- **Style**: the Google style guides, enforced by the check targets. See "Style
  guides" under Code Style & Conventions, and [Style](#style) below.
- **Documentation**: the guides live under `docs/` (see the
  [documentation index](../index.md)). Update the page of the project you
  change. See "Documentation" under Code Style & Conventions.

## Style

The repository follows the
[Google style guides](https://google.github.io/styleguide/) that apply to its
files. Each is enforced by a tool from the dev shell or `bun.lock`, never by
hand; `AGENTS.md` ("Style guides") keeps the rules that no tool checks.

### Shell

The [Shell Style Guide](https://google.github.io/styleguide/shellguide.html) for
`*.sh`:

- `repo:lint` runs ShellCheck, with the optional checks in `.shellcheckrc` that
  match the guide: `[[ ]]`, braced `"${var}"`, no masked return values, and no
  `set -e` silently disabled in a function called as a condition or inside
  `$(...)` (SC2310 and SC2311).
- `repo:fmt` runs shfmt, with the guide's layout in `.editorconfig`: two-space
  indent, indented `case` branches, `|` and `&&` at the start of a continued
  line, and a space after redirections. `repo:fmt-fix` formats in place.
- A script that Git hooks run, possibly on a bash older than 4.4, tolerates
  `shopt -s inherit_errexit` missing.

### Markdown

The
[Markdown Style Guide](https://google.github.io/styleguide/docguide/style.html)
for hand-written `*.md` (not the generated Nx skills under `.agents/skills` or
the Nx block of `CLAUDE.md` and `AGENTS.md`):

- `repo:lint` runs markdownlint-cli2 (rules in `.markdownlint-cli2.jsonc`) and
  `repo:fmt` runs Prettier with the 80-column wrap in `.prettierrc.json`;
  `repo:fmt-fix` formats in place.
- Not adopted: Prettier writes `-` bullets with the text one space after the
  marker, so the guide's `*` with four-column text is not used, and the explicit
  `<a id>` anchor before each heading is not used either (headings keep their
  generated anchors).
- Nested `.markdownlint-cli2.jsonc` files under `.github/` and `.claude/agents/`
  turn off the first-line-heading rule (MD041) for the title-less pull request
  template and the front-matter agent files.

### TypeScript and CSS

They follow their guides in the `home`, `ui` and `auth` projects, checked by
their Prettier and ESLint targets.
