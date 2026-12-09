# Project identity

`infra/live/prod/env.hcl` is the only place that sets the project id and the
billing account. The project module takes `billing_account` as a required input
and does not embed an account id.

The project id is `matabar-online-prod`. If Google says that id is already
taken, change `project_id` in `env.hcl` and apply again. `org_id` and
`folder_id` stay null so the project is created with no organization parent. Set
exactly one of them when the Google account belongs to Cloud Identity or
Workspace.

The project unit enables every API in `project_bootstrap_services` and
`project_services` in `infra/live/prod/env.hcl`; together they equal the live
set. Add or remove an API there only. `servicemanagement`, `storage-api` and
`storage-component` were turned on by Google and Firebase as dependencies, and
`fcmregistrations`, `firebaseappdistribution` and `firebaseinstallations` by
Firebase when the App Check web app was created
([#425](https://github.com/matabar/matabar/issues/425)); all six are adopted
with `import` blocks that the unit generates into `imports.tf`.
`google_project_service` is not authoritative: an API enabled outside code does
not show in a plan, and CI never plans this bootstrap unit. The CI unit
`project-checks` covers that (see
[Plan, deploy and drift](plan-deploy-drift.md)).

Firebase is on the project: Identity Platform's `initializeAuth` added it
([#67](https://github.com/matabar/matabar/issues/67)). The unit adopts it as
`google_firebase_project` (only in the `google-beta` provider, pinned like
`google`; `firebase_enabled = true`) with an `import` block and
`prevent_destroy`, since the API cannot remove Firebase from a project. The
apply identity has no `firebase.projects.update`, which is one reason this lives
in the bootstrap tier ([#100](https://github.com/matabar/matabar/issues/100)).

The project has no default service accounts. The default Compute Engine account
held `roles/editor` and was deleted with `gcloud` during the cleanup of
[#95](https://github.com/matabar/matabar/issues/95). The unit states that in
code with `google_project_default_service_accounts` (`action = "DELETE"`,
`restore_policy = "NONE"`, `delete_default_service_accounts = true`). The
resource acts only when it is created: it deletes any default account it finds
(none exist now, so the apply changed nothing live). If the Compute API is ever
enabled again, a default account may come back; `project-checks` reports the
API, and replacing this resource (`-replace`) deletes such an account.

Linking billing requires `roles/billing.user` on billing account
`01840C-61ACE5-5FE73D`. Creating the project with no organization uses the
identity that owns the Application Default Credentials. Inside an organization,
that identity also needs `roles/resourcemanager.projectCreator`.
