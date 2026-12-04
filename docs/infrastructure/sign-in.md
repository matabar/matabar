# Sign-in (`identity-platform`)

Phase 3 of [#64](https://github.com/matabar/matabar/issues/64)
([#67](https://github.com/matabar/matabar/issues/67)). The CI-applied unit
`europe-west3/projects/matabar-prod/identity-platform` manages:

- **Identity Platform** (`google_identity_platform_config`). The owner
  initializes it once (owner step 2 below) and the unit imports it with an
  `import` block. The apply identity does not create it: `initializeAuth` also
  adds Firebase to the project, which needs `firebase.projects.update` and
  `serviceusage.services.enable` (the first apply failed with
  `403 INSUFFICIENT_PERMISSION`; the audit log showed `AddFirebase` denied
  `firebase.projects.update`). Those would be standing rights used once, and the
  second would let the apply identity turn on any API. After the import the
  apply identity only reads and updates the configuration and the Hosting site
  below (`identityPlatformConfigAdmin`). The configuration can never be deleted.
  The only authorized domain is `matabar.online`. Email, phone and anonymous
  sign-in are off, so Google is the only method.
- **The OAuth client secret's container**, Secret Manager secret
  `google-oauth-client-secret`, with automatic replication. OpenTofu never sets
  its value. The plan identity gets `roles/secretmanager.secretAccessor` on this
  secret only, because it reads the value while planning the Google provider.
  The apply identity reads it through the custom role `secretContainersAdmin`.
  The app never reads it. The plan identity can therefore read the secret (here
  and through `firebaseauth.configs.getSecret`), so any pull-request branch in
  this repository could print it through a modified plan. Fork pull requests get
  no credentials; this is accepted for this low-value secret.
- **The Google provider** (`google.com`), configured with the public client ID
  (`google_client_id` in the unit: the console-made Web client "matabar.online
  home", see [The one console exception](console-exception.md)) and the secret
  from Secret Manager. Setting `google_client_id` to null turns it off. The
  secret version must exist before a plan with the provider on: the plan reads
  it. **The secret is stored in state**: provider 8.12.0 has no write-only
  `client_secret` for this resource, and the ephemeral secret-version resource
  cannot feed a normal attribute. The state bucket is private and the owner
  accepted this. Plans show the value as sensitive.
- **The Firebase Hosting default site** `matabar-online-prod`
  (`google_firebase_hosting_site`, `google-beta` provider, `hosting_site_id`).
  Firebase created it when it was added to the project; it serves
  `https://matabar-online-prod.firebaseapp.com/__/auth/*`, which `apps/home`
  proxies for sign-in. A default site cannot be created or deleted, so the
  module adopts it with an `import` block
  ([#100](https://github.com/matabar/matabar/issues/100)) and `prevent_destroy`.
  `app_id` stays unset: linking a web app would change what the site serves. The
  plan identity reads it (`firebasehosting.sites.get` in `planRunReader`), the
  apply identity reads and updates it (`identityPlatformConfigAdmin`).
- **A browser API key** `home-web` for the client SDK on the sign-in page. It
  may call only `identitytoolkit` and `securetoken`, and only from
  `https://matabar.online/*`. It is public by design and is committed in
  `apps/home`. Read it with
  `gcloud services api-keys get-key-string "$(terragrunt output -raw api_key_name)"`.

Prerequisites: the bootstrap change in
[Sign-in foundation](sign-in-foundation.md), applied by the owner.

The authorized domains and the API key's referrers replace Identity Platform's
defaults (`localhost`, `<project>.firebaseapp.com`, `<project>.web.app`).
Sign-in against the real project therefore works only from
`https://matabar.online`; local development of `apps/home` runs without real
credentials.

**After initializing Identity Platform, check for a second API key** (on a
rebuild). Initialization may create a project key of its own (the configuration
exposes `client.api_key`); list keys with
`gcloud services api-keys list --project matabar-online-prod`. A key besides
`home-web` is outside code: adopt it into the unit with an `import` block, or
delete it and record that in [Outside code](outside-code.md) (as was done on
2026-12-02, below).

Owner steps, in order (the unit stops at each one that needs the owner):

1. **State**: nothing to do; the unit's first CI plan creates it (see
   [State Backend](state-backend.md)).
2. **Initialize Identity Platform** once, before the unit's import is planned.
   This is the call the provider would make, with the owner's own credentials
   (the token stays in a header and is not printed):

   ```bash
   curl -sS --fail-with-body -X POST -H "Authorization: Bearer $(gcloud auth print-access-token)" -H "X-Goog-User-Project: matabar-online-prod" --json '{}' https://identitytoolkit.googleapis.com/v2/projects/matabar-online-prod/identityPlatform:initializeAuth
   ```

   Rebuilding the project repeats this step.

3. **Google Auth Platform** (console, project `matabar-online-prod`):
   - **Branding**: app name `matabar.online`; user support email (your Google
     account email or a Google Group you manage; it is shown to people signing
     in and is never committed); developer contact email; home page
     `https://matabar.online/`; privacy policy `https://matabar.online/privacy`;
     terms `https://matabar.online/terms`; authorized domain `matabar.online`.
   - **Audience**: External.
   - **Data access**: only `openid`, `email` and `profile`.
   - **Clients**: create a Web application client with JavaScript origin
     `https://matabar.online` and redirect URI
     `https://matabar.online/__/auth/handler`. `apps/home` serves `/__/auth/*`
     by proxying it to `matabar-online-prod.firebaseapp.com`, so Google shows
     `matabar.online` and sign-in works in browsers that block third-party
     storage.
   - The client ID is public: put it in the unit's `google_client_id` in a pull
     request.
4. **Add the secret value** after the unit's first apply, without echoing it or
   leaving it in shell history:

   ```bash
   read -rs S && printf %s "$S" | gcloud secrets versions add google-oauth-client-secret --project matabar-online-prod --data-file=- ; unset S
   ```

   To rotate the secret, add a new version the same way, then re-run the Deploy;
   the data source reads the latest version.

5. **Publish** the app (Google Auth Platform, Audience, Publish app) once the
   privacy and terms pages are live. With only basic scopes no review is
   required. Without brand verification Google shows the domain instead of the
   app name. Brand verification is optional and needs the owner's own Search
   Console ownership of `matabar.online`; the existing ownership belongs to the
   apply service account.

Second-key check, result (2026-12-03): initialization created "Browser key (auto
created by Firebase)", unrestricted, with a broad Firebase API list. The owner
deleted it, so only `home-web` remains. The configuration's `client.api_key`
still names the deleted key. The sign-in design does not use it: the sign-in
page in `apps/home` (added by the login pull request of #67) passes `home-web`
to the auth handler. The handler could only pick up another key from
`/__/firebase/init.json`. `apps/home` does not proxy that path (Next answers
404), and on `firebaseapp.com` it returns 404 too (checked 2026-12-03): the
project has the Firebase Hosting default site above but no Firebase web app.
