# Adding a project

1. Create `apps/<name>` (deployable) or `packages/<name>` (shared code) with a
   `project.json`: `name`, `projectType`, `tags` (`type:app` or `type:package`,
   plus `scope:<name>`), and a target per check with `inputs` (start from
   `default`; add `{ "runtime": "<tool> --version" }` for tool versions). Mark
   deterministic targets `"cache": true`; the default is off. Use
   `nx:run-commands` for the commands.
2. If it needs a tool beyond the dev shell's, add the package to `flake.nix`
   (all tools are on the `PATH` for every project; `flake.lock` pins them).
   `check` and `check:all` need no change. Give it a README, and add a commit
   scope (its directory name) to `AGENTS.md` and to the `scopes` input of the
   `title` job in `.github/workflows/pr-checks.yml`.
3. If it adds a task that touches the repo's files (build, deploy, format), make
   it a target too. If it adds a check target that no job runs, add a job to
   `pr-checks.yml` that runs `nx affected -t <target>`, and list it in `ci`'s
   `needs` and `allowed-skips`. Targets that already have a job (for example
   `fmt`) run for the new project with no workflow change.
4. `nx show projects` should list it; `nx graph` should show it.

Boundary rules: the `@nx/enforce-module-boundaries` ESLint rule in the root
`eslint.config.mjs` enforces the tags through each project's `lint` target (and
so the `checks` job of `ci`): `type:app` may depend on `type:package`;
`type:package` only on `type:package`; `type:infra` and `type:repo` on none. A
new JavaScript project needs no extra setup beyond its tags and a `lint` target
that uses the shared config; a new tag combination is added to `depConstraints`
there. The rule checks JavaScript and TypeScript imports only. A project must
import its own files relatively (`../lib/utils`), not through its package name,
or the rule fails.
