---
name: terragrunt-unit
description:
  Add, change, move or remove a Terragrunt unit or an OpenTofu module under
  infra/ in this repository (a new unit for a GCP or GitHub resource, a new
  module, new dependency or inputs, a new region). Walks the repository's unit
  rules in AGENTS.md and the pages under docs/infrastructure/, then runs the
  infra checks.
when_to_use:
  Use when asked to "add a unit for X", "add a Terragrunt module", "create a
  terragrunt.hcl", "manage X with OpenTofu", "bring X into code", "import X into
  Terraform", or to edit any file under infra/live/ or infra/modules/.
---

# Adding or changing a Terragrunt unit

This skill is a checklist, not a rulebook. The rules live in `AGENTS.md` and the
pages under `docs/infrastructure/`; read the sections and pages it names and
follow them as written. If this list and those files disagree, the files win.
Change a rule there, not here; update this list only when a page or section it
names moves or is renamed, in the same pull request.

## 1. Read the rules first

- `AGENTS.md`, "Infrastructure Conventions": every bullet applies to a unit. In
  particular "Infrastructure as code, one exception", "Bootstrap Tier", "Apply
  Order", "Dependency mocks", "Bootstrap outputs" and "Live Layout".
- `AGENTS.md`, "Code Style & Conventions" (naming, `infra:fmt-fix`, the `infra`
  Nx targets) and "Workflow & Git" (branch, scope `infra`, one concern per pull
  request).
- `docs/infrastructure/`: `index.md` ("Directory structure"),
  `state-backend.md`, `bootstrap.md` ("Terragrunt dependencies"),
  `outside-code.md`, `plan-deploy-drift.md` ("Unit selection"), and the page of
  the stack you touch (for example `cloud-run-service.md`, `dns.md`,
  `github-repositories.md`).

## 2. Decide where the unit goes

- Tier: CI-applied (GCS backend from `infra/root.hcl`) or bootstrap tier (local
  backend). A new unit is CI-applied unless `AGENTS.md` "Bootstrap Tier" says
  otherwise; never add a local-backend unit without the owner's decision.
- Path and region: follow "Live Layout" in `AGENTS.md` and the live list in
  `docs/infrastructure/index.md` "Directory structure" (which also holds the
  non-GCP units, such as `github/repos`). Copy the `include`, `locals` and
  `terraform.source` shape of a sibling unit in the same directory rather than
  inventing one.
- Module: reuse one under `infra/modules/` if it fits; a new module goes under
  `infra/modules/<provider>/<name>` and into the module list in
  `docs/infrastructure/index.md` "Directory structure".

## 3. Write the unit

Check each item against the rule it names; do not restate the rule in code
comments.

- Shared values (project id, state bucket, service account addresses) come from
  `infra/live/prod/env.hcl` and `region.hcl` ("Bootstrap outputs").
- Bootstrap units appear only in a `dependencies` block, for ordering
  ("Bootstrap outputs", "Apply Order").
- Every `dependency` that feeds `inputs` has `mock_outputs` for each output it
  reads and the allowed commands from "Dependency mocks".
- A unit that cannot run in CI skips itself with an `exclude` block keyed on an
  environment variable (`docs/infrastructure/plan-deploy-drift.md`, "Unit
  selection").
- Something that already exists is adopted with an `import` block, never
  recreated or fixed by hand ("Infrastructure as code, one exception").
- No hand-written unit selection in workflows; the Git filter in
  `.github/workflows/terragrunt-run.yml` picks the new unit up
  (`docs/infrastructure/plan-deploy-drift.md`, "Unit selection").

## 4. Find what the unit needs from elsewhere

These are the places past changes missed. Each is a separate change in code,
often in a bootstrap unit the owner applies:

- A Google API the unit uses must be enabled by the project unit
  (`docs/infrastructure/project-identity.md`, "Project identity", says where the
  list lives).
- The plan and apply identities need roles to read and change the new resources
  (`bootstrap/github-wif`, `docs/infrastructure/github-actions-identity.md`
  "GitHub Actions identity").
- Anything that must stay outside code needs the owner's decision recorded in
  `docs/infrastructure/outside-code.md` "Outside code" before it is merged.

If the change needs a bootstrap-tier apply, say so in the pull request: the
owner applies the bootstrap tier locally, never from a cloud agent, and CI
applies the rest after merge (`AGENTS.md`, "Apply Order").

## 5. Document

Update `docs/infrastructure/index.md` (the directory list) and the `docs/` page
of the stack in the same pull request, and `AGENTS.md` if a convention changed
(`AGENTS.md`, "Documentation").

## 6. Run the checks

From the repository root:

```bash
bun --bun nx run-many -p infra -t fmt validate tflint trivy
```

`bun run check` covers the same targets for every affected project. Fix a
failing check in the unit, not in the check. Read the plan on the pull request
(`plan-comment`) before asking for review. These checks and review are the
backstop; this skill is advisory.
