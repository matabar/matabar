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

## Billing budget

The project unit also holds a monthly budget on billing account
`01840C-61ACE5-5FE73D`, counting only this project's spend
([#491](https://github.com/matabar/matabar/issues/491)). Before it, a runaway
Cloud Run, Firestore or Artifact Registry bill would have shown only on the
invoice. `budget` in `infra/live/prod/env.hcl` sets it: 10 units a month in the
billing account's own currency (the module sets no currency code, so the budget
always matches the account), with alerts at 50%, 90% and 100% of actual spend
and at 100% of forecast spend. Change the amount or the thresholds there only.
Credits count against spend (`INCLUDE_ALL_CREDITS`).

Alerts go by email to Google's default recipients, the billing account's
administrators and users; no address is in code, because this repository is
public. A Pub/Sub topic or a Cloud Monitoring channel would be the next step if
alerts should reach somewhere else. A budget only alerts: it never stops
spending.

The budget lives in this owner-applied bootstrap unit rather than in a CI unit
(the owner's decision on #491). A budget belongs to the billing account, not the
project, so a CI unit would need the plan and apply identities to hold roles on
the billing account, beyond the project. The owner's user credentials already
manage the account. The cost is that the daily drift plan does not see the
budget; run `infra:bootstrap-plan` to check it.

The Billing Budgets API refuses user credentials without a quota project, so the
module gives the budget its own provider with `billing_project` set to this
project and `user_project_override` on. That makes
`billingbudgets.googleapis.com` one of the project's APIs (in
`project_services`). The default provider keeps no quota project, so creating
the project on a rebuild does not need the project to exist. Creating or
changing the budget needs a billing role on the account that includes
`billing.budgets.create` and `update` (Billing Account Administrator, which the
account's creator holds, or `roles/billing.costsManager`).

Owner steps after the pull request of #491 merges, on the machine that holds the
bootstrap state (see [Bootstrap and cutover](bootstrap.md)):

1. `git switch main && git pull`.
2. `bun --bun nx run infra:bootstrap-plan` and read the plans:
   - `project`: 2 to add, 0 to change, 0 to destroy
     (`google_project_service.services["billingbudgets.googleapis.com"]` and
     `google_billing_budget.this[0]`).
   - `tfstate` and `github-wif`: no changes.
3. `bun --bun nx run infra:bootstrap-apply`, answering `yes` for the project
   unit.
4. Check which APIs are now enabled (read-only):
   `gcloud services list --enabled --project=matabar-online-prod`, and report
   any that is not in `project_services`.

From the merge until that apply, `project-checks` reports
`billingbudgets.googleapis.com` as missing, so the daily drift plan opens or
updates its issue; the apply clears it.
