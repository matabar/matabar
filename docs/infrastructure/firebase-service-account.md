# Firebase service account and Hosting permissions

[#100](https://github.com/matabar/matabar/issues/100), gap 5 and the permissions
for gaps 4 and 6.2. All in `bootstrap/github-wif`, which owns the project's
service accounts and project IAM (CI must not administer either):

- **`firebase-adminsdk-fbsvc@`** was created by Firebase when it was added to
  the project (2026-12-02), with project-wide
  `roles/iam.serviceAccountTokenCreator` (it could mint tokens for every service
  account, the apply identity included) and
  `roles/firebase.sdkAdminServiceAgent`. It was disabled with `gcloud` the same
  day, then adopted disabled by this unit
  ([#106](https://github.com/matabar/matabar/pull/106)). Nothing in this
  repository uses it, and Google sign-in was confirmed working with it disabled
  (2026-12-03), so it is **deleted**
  ([#95](https://github.com/matabar/matabar/issues/95) 3.1). Firebase creates
  this account when a project is created or Firebase is added to one; adding
  Firebase again would bring it back.
- Two `google_project_iam_member_remove` resources
  (`firebase_admin_sdk_token_creator`, `firebase_admin_sdk_service_agent`) keep
  both roles removed for that account id
  (`firebase_admin_sdk_service_account_id`). If Firebase ever creates the
  account again and grants either role, the owner's next plan of this unit shows
  it. Google keeps a deleted account restorable for 30 days
  (`gcloud iam service-accounts undelete`), but restoring it would contradict
  this code: change the code instead.
- **Deletion order.** The `roles/firebase.sdkAdminServiceAgent` binding must be
  removed before the account is deleted, or the project policy keeps a
  `deleted:serviceAccount:` entry. OpenTofu does not order the destroy of the
  account (removed from the configuration) after the create of the binding
  removal, so the owner applies in two steps (see "Owner steps" below).
- **Plan identity**: `planRunReader` gains `firebasehosting.sites.get` (plans of
  the Firebase Hosting site in `identity-platform`) and
  `serviceusage.services.list` (the drift check of the enabled API set).
- **Apply identity**: `identityPlatformConfigAdmin` gains
  `firebasehosting.sites.get` and `firebasehosting.sites.update`, for the same
  Hosting site. The default site cannot be created or deleted.

Owner steps (done on 2026-12-03; kept as the record, and as the order to follow
if Firebase creates the account again):

1. Remove the binding first, with user credentials (see
   [Bootstrap and cutover](bootstrap.md)):

   ```bash
   bun --bun nx run infra:tg -- --working-dir live/prod/gcp/europe-west4/bootstrap/github-wif apply -target=google_project_iam_member_remove.firebase_admin_sdk_service_agent
   ```

   Expected plan: **1 to add**
   (`google_project_iam_member_remove.firebase_admin_sdk_service_agent[0]`), 0
   to change, 0 to destroy. OpenTofu warns that the apply is targeted; that is
   expected here.

2. Then apply the whole unit:

   ```bash
   bun --bun nx run infra:tg -- --working-dir live/prod/gcp/europe-west4/bootstrap/github-wif apply
   ```

   Expected plan: 0 to add, 0 to change, **1 to destroy**
   (`google_service_account.firebase_admin_sdk[0]`).

3. Check that `gcloud projects get-iam-policy matabar-online-prod` names no
   `firebase-adminsdk` member, that `https://matabar.online/__/auth/handler`
   still returns 200, and that a plan of the unit shows no changes. Then tell
   the orchestrating session or the pull request.
