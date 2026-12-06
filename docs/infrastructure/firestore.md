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
   TTL policy and the rules release, applied by Deploy after merge. Its plan
   fails with 403 until the bootstrap change is applied.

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
