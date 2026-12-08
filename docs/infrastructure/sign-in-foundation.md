# Sign-in foundation

Phase 3 of [#64](https://github.com/matabar/matabar/issues/64)
([#67](https://github.com/matabar/matabar/issues/67)) adds Google sign-in with
GCP Identity Platform. As with the Cloud Run foundation, the prerequisites sit
in the two bootstrap-tier units: **the owner applies them locally and CI never
does**. The CI-applied `identity-platform` unit comes in a later pull request;
its plan fails with 403 until these are applied.

What the bootstrap change contains:

- `projects/matabar-prod/project` enables `identitytoolkit.googleapis.com`
  (Identity Platform; initializing it needs the project's billing, which is
  already linked), `secretmanager.googleapis.com` (the OAuth client secret) and
  `apikeys.googleapis.com` (the browser API key of the sign-in page).
- `bootstrap/github-wif` adds:
  - **Apply roles** for the `identity-platform` unit. Two custom roles:
    - `identityPlatformConfigAdmin`:
      `firebaseauth.configs.create|get|update|getSecret`. It covers initializing
      Identity Platform and configuring the Google provider. (Later also
      `firebasehosting.sites.get|update`; see
      [Firebase service account and Hosting permissions](firebase-service-account.md).)
      `roles/identityplatform.admin` would also give CI every user and the power
      to create sessions.
    - `secretContainersAdmin`: secrets
      `create|get|list|update|delete|getIamPolicy|setIamPolicy` and versions
      `get|list|access`. CI can create the secret container, grant access to it
      and read the value for the provider. It cannot add, disable or destroy
      versions; `roles/secretmanager.admin` could.

      Plus `roles/serviceusage.apiKeysAdmin` for the browser key.

  - **Plan roles** `roles/secretmanager.viewer` (secret metadata and IAM policy)
    and `roles/serviceusage.apiKeysViewer`. The custom role `planRunReader`
    gains `firebaseauth.configs.get` and `firebaseauth.configs.getSecret`,
    because refreshing the Google provider configuration returns its client
    secret. The predefined viewer roles lack `getSecret` and include user data.
    As a result, the plan identity can read the OAuth client secret, so a
    pull-request branch in this repository could print it through a modified
    plan; fork pull requests get no credentials. This is accepted for this
    low-value secret.
  - **Runtime role** for `home-run`: a custom role `homeAuthUsers` with
    `firebaseauth.users.createSession`, `.get`, `.update` and `.delete`. This is
    the narrowest grant that lets the app create session cookies, check
    revocation, revoke sessions and delete a user. The nearest predefined role,
    `roles/firebaseauth.admin`, also manages the configuration. The app uses the
    Cloud Run metadata credentials. It has no key and reads no secret. It stays
    in this unit because the CI apply identity cannot set project IAM.

Owner steps, in order:

1. Apply the two units with user credentials and read the plans first:

   ```bash
   bun --bun nx run infra:tg -- --working-dir live/prod/gcp/europe-west4/projects/matabar-prod/project apply
   bun --bun nx run infra:tg -- --working-dir live/prod/gcp/europe-west4/bootstrap/github-wif apply
   ```

   Expected plans:
   - The project unit adds three services.
   - `github-wif` adds three project role members (one apply, two plan) and
     three custom roles with their members (`homeAuthUsers`,
     `identityPlatformConfigAdmin`, `secretContainersAdmin`). It updates
     `planRunReader` in place (two more permissions, new description) and the
     runtime account's description.
   - Nothing is destroyed.

2. Tell the orchestrating session or the pull request that this is done (the
   apply refreshes the `bootstrap-backup/` copy of the state by itself).

## App Check prerequisites

The first of four pull requests that protect sign-in with Firebase App Check and
reCAPTCHA Enterprise ([#377](https://github.com/matabar/matabar/issues/377);
then [#378](https://github.com/matabar/matabar/issues/378) for the resources in
the `identity-platform` unit,
[#379](https://github.com/matabar/matabar/issues/379) for the client in
monitor-only mode and [#380](https://github.com/matabar/matabar/issues/380) for
enforcement). Like the rest of this page it only changes the bootstrap tier, so
the `identity-platform` plan of #378 fails with 403 until the owner applies it.

- `projects/matabar-prod/project` enables `firebaseappcheck.googleapis.com`
  (Firebase App Check) and `recaptchaenterprise.googleapis.com` (its attestation
  provider for the sign-in page). Enabling them costs nothing on its own.
- `bootstrap/github-wif`:
  - **Plan reads** in `planRunReader`: `firebase.clients.get` (the Firebase web
    app), `firebaseappcheck.recaptchaEnterpriseConfig.get`,
    `firebaseappcheck.services.get` and `recaptchaenterprise.keys.get`. None of
    the predefined viewer roles the plan identity holds covers them.
  - **Apply role** `appCheckAdmin`, a new custom role rather than more
    permissions in `identityPlatformConfigAdmin`, which configures Identity
    Platform itself: `firebase.clients.create|get|update`,
    `firebase.projects.get` (in every predefined Firebase role; the web app is
    created by a long-running operation on the Firebase project),
    `firebaseappcheck.recaptchaEnterpriseConfig.get|update`,
    `firebaseappcheck.services.get|update` and
    `recaptchaenterprise.keys.create|get|update|delete`. Its binding waits for
    `time_sleep.app_check_role_propagation`
    ([Bootstrap and cutover](bootstrap.md)).
  - Not granted: deleting or undeleting web apps (#378 abandons the app on
    destroy instead), App Check debug tokens (#378 manages none, because the
    provider keeps the secret token in state), and
    `serviceusage.services.enable`. `roles/firebase.admin`,
    `roles/firebaseappcheck.admin` and `roles/recaptchaenterprise.admin` would
    give all of these.

Owner steps, after the pull request merges, on the machine that holds the
bootstrap state, with the dev shell and both `gcloud` logins (see
[Bootstrap and cutover](bootstrap.md)):

1. `git switch main && git pull`.
2. `bun --bun nx run infra:bootstrap-plan` and read the plans:
   - `project`: two services to add (`firebaseappcheck.googleapis.com`,
     `recaptchaenterprise.googleapis.com`).
   - `tfstate`: no changes.
   - `github-wif`: 3 to add, 1 to change, 0 to destroy. It adds
     `google_project_iam_custom_role.app_check_admin`,
     `time_sleep.app_check_role_propagation` and
     `google_project_iam_member.apply_app_check`, and updates
     `google_project_iam_custom_role.plan_run_reader` in place (four more
     permissions, new description).
3. `bun --bun nx run infra:bootstrap-apply`, answering `yes` for each unit. The
   `github-wif` apply waits 60 seconds before the last binding.
4. Check which APIs are now enabled (read-only):
   `gcloud services list --enabled --project=matabar-online-prod`. Report any
   API that Google switched on with these two and that is not in
   `project_services`; the `project-checks` unit fails its check until it is
   listed ([Firestore](firestore.md), "Dependent APIs", explains why).

From the merge until the owner's apply, `project-checks` reports the two new
APIs as missing, so the daily drift plan opens or updates its issue; the apply
clears it.
