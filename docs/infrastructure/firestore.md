# Firestore

Accounts ([#298](https://github.com/matabar/matabar/issues/298)) keeps each
person's profile and profile photo in the Firestore Native `(default)` database
in `europe-west4`. The app reaches it only from the server, as the runtime
service account `home-run`; a deny-all security rules release blocks every
client. It is built in two tiers, like sign-in:

1. **Bootstrap** ([#302](https://github.com/matabar/matabar/issues/302)): the
   APIs and the IAM grants below, in the bootstrap-tier units. **The owner
   applies them locally and CI never does**, because the CI apply identity has
   no role that sets project IAM.
2. **The `firestore` unit**
   ([#303](https://github.com/matabar/matabar/issues/303)): the database, its
   TTL policy and the rules release, applied by Deploy after merge (see
   [The `firestore` unit](#the-firestore-unit)). Its plan fails with 403 until
   the bootstrap change is applied.

## Bootstrap change

- `projects/matabar-prod/project` enables `firestore.googleapis.com` (the
  database) and `firebaserules.googleapis.com` (the security rules), listed in
  `project_services` in `infra/live/prod/env.hcl` (see
  [Project identity](project-identity.md)).
- `bootstrap/github-wif` adds:
  - **Runtime grant** for `home-run`: `roles/datastore.user` with an IAM
    condition,
    `resource.name == "projects/matabar-online-prod/databases/(default)"`, so it
    reads and writes documents in that one database only. The database id is the
    module's `firestore_database_id` input (default `(default)`). The
    project-level permissions in the role (`resourcemanager.projects.get` and
    the like) do not match the condition and are not granted; the app does not
    need them.
  - **Apply role** `firestoreConfigAdmin`, a custom role for the
    `github-tf-apply` service account, bound after a 60-second `time_sleep` so a
    new custom role has propagated
    ([#121](https://github.com/matabar/matabar/issues/121)). It holds
    `datastore.databases.create|getMetadata|list|update`,
    `datastore.schemas.get|list|update` (TTL field policies; the
    [TTL docs](https://cloud.google.com/firestore/docs/ttl) still name
    `datastore.indexes.*`, which the
    [Firestore IAM page](https://cloud.google.com/firestore/docs/security/iam)
    says were renamed `datastore.schemas.*`, the old names remaining an alias),
    `datastore.operations.get|list`,
    `firebaserules.rulesets.create|delete|get|list` and
    `firebaserules.releases.create|delete|get|list|update`. It has no
    `datastore.entities.*`, no `datastore.databases.get` (which starts
    transactions), no export, import, bulk delete, clone or database delete: CI
    can manage the database but never read or erase documents.
    `roles/datastore.owner` and `roles/firebaserules.admin` would give it all of
    those.
  - **Plan reads** in the custom role `planRunReader`:
    `datastore.databases.getMetadata|list`, `datastore.schemas.get|list`,
    `firebaserules.rulesets.get|list` and `firebaserules.releases.get|list`.
    Pull-request and drift plans can refresh the database, the TTL policy and
    the rules, but cannot read documents.

The apply identity can release any ruleset, so a merged change could open the
database to clients. Review of the `firestore` unit is the guard, as for every
other resource CI applies.

## Owner steps

After the pull request merges, on the machine that holds the bootstrap state,
with the dev shell and both `gcloud` logins (see
[Bootstrap and cutover](bootstrap.md)):

1. `git switch main && git pull`.
2. `bun --bun nx run infra:bootstrap-plan` and read the plans:
   - `project`: two services to add (`firestore.googleapis.com`,
     `firebaserules.googleapis.com`).
   - `tfstate`: no changes.
   - `github-wif`: 4 to add, 2 to change, 0 to destroy. It adds
     `google_project_iam_member.runtime_firestore_user` (with its condition),
     `google_project_iam_custom_role.firestore_config_admin`,
     `time_sleep.firestore_role_propagation` and
     `google_project_iam_member.apply_firestore_config`, and updates
     `google_project_iam_custom_role.plan_run_reader` (eight more permissions,
     new description) and `google_service_account.runtime` (description) in
     place.
3. `bun --bun nx run infra:bootstrap-apply`, answering `yes` for each unit. The
   `github-wif` apply waits 60 seconds before the last binding.
4. Check which APIs are now enabled (read-only):
   `gcloud services list --enabled --project=matabar-online-prod`. Enabling
   Firestore may switch on dependent APIs (see below); report any that are not
   in `project_services`.

## Dependent APIs

Google can switch on other APIs when one is enabled, as it did for
`servicemanagement`, `storage-api` and `storage-component`
([#95](https://github.com/matabar/matabar/issues/95)). The one most likely here
is `datastore.googleapis.com` (Cloud Datastore API, which shares Firestore's
backend). The CI unit `project-checks` fails its check in every plan when the
live set differs from `env.hcl`, and a failed check counts as a change (see
[Plan, deploy and drift](plan-deploy-drift.md), "Project checks"); the
`firestore` unit's pull request adds any such API to `project_services`.

From the merge until the owner's apply, `project-checks` also reports the two
new APIs as missing: the daily drift plan opens or updates the
`Drift detected in matabar` issue, and every Deploy run starts its `apply` job
(which skips this unit). The owner's apply clears it; the next drift plan with
no change closes the issue.

The owner's apply of [#311](https://github.com/matabar/matabar/pull/311) turned
on no dependent API (`datastore.googleapis.com` stayed off), so the `firestore`
unit's pull request left `project_services` as it was.

## The `firestore` unit

`europe-west4/projects/matabar-prod/firestore`, from the module
`infra/modules/gcp/firestore`, is applied by Deploy after merge (see
[Plan, deploy and drift](plan-deploy-drift.md)). Its `dependencies` list
`project` and `bootstrap/github-wif` for order only; the project id and the
region come from `env.hcl` and `region.hcl`. It manages:

- **The database** (`google_firestore_database`): `(default)`, Firestore Native,
  in `europe-west4`, with pessimistic concurrency and App Engine integration
  off. `(default)` is the only database Firestore's free tier covers, and the
  `home-run` grant's condition names it (`database_id` in the unit must match
  `firestore_database_id` in `github-wif`).
  - **Recovery copies**: point-in-time recovery is on, which keeps 7 days of
    versions, and there is no backup schedule (the owner's decision in the
    Accounts design), so the site's own copies of erased data are gone within 7
    days.
  - **Delete protection** is on, so Google refuses to delete the database, and
    the apply identity has no delete permission anyway.
  - `deletion_policy = "ABANDON"`: removing the resource from code drops it from
    state and keeps the data. `prevent_destroy` makes a change that would
    replace the database (location, type, id) fail at plan instead.
- **TTL policies** (`google_firestore_field` with `ttl_config`), one per entry
  of the module's `ttl_fields` input. The unit sets one, on `profiles.expireAt`:
  the app never deletes the marker an account deletion leaves, so Firestore
  always removes it, usually within 24 hours of `expireAt` (see
  [Account deletion](../apps/home.md#account-deletion)). Indexing of the field
  stays the database default.
- **Security rules**: a ruleset from the module's `firestore.rules`, which
  denies every read and write, and the `cloud.firestore` release that points the
  database at it. Rules apply only to client SDKs; the app's server credentials
  (IAM) are not subject to them. They matter because signed-in browsers hold
  Firebase ID tokens, which Firestore would otherwise accept from clients. A
  ruleset cannot change in place, so any edit to `firestore.rules`, even
  whitespace, plans the ruleset as a replacement (the new one is created before
  the release moves to it, then the old one is deleted). Deploy's guard counts a
  replacement as a destroy, so after such a merge the `apply` job does not run,
  the "Deploy blocked" issue opens, and the change lands only when the owner
  runs Deploy with `allow_destroy` (see
  [Plan, deploy and drift](plan-deploy-drift.md), "No human approval; the plan
  is the guard"). Plan a rules change with that run in mind.

The plan identity refreshes all of it with the metadata reads in
`planRunReader`, and the apply identity changes it with `firestoreConfigAdmin`
(see [Bootstrap change](#bootstrap-change)); neither can read a document.

The first apply creates the database, which takes a minute or two, then the TTL
policy (a long-running field update) and the rules release. Check it
(read-only):

```bash
gcloud firestore databases describe --database='(default)' --project=matabar-online-prod
```
