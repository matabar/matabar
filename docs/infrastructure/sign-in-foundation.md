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
   terragrunt --working-dir infra/live/prod/gcp/europe-west3/projects/matabar-prod/project apply
   terragrunt --working-dir infra/live/prod/gcp/europe-west3/bootstrap/github-wif apply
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
