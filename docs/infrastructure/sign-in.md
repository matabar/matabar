# Sign-in (`identity-platform`)

Phase 3 of [#64](https://github.com/matabar/matabar/issues/64)
([#67](https://github.com/matabar/matabar/issues/67)). The CI-applied unit
`europe-west4/projects/matabar-prod/identity-platform` manages:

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
  may call only `identitytoolkit`, `securetoken` and `firebaseappcheck` (the App
  Check token exchange, see [App Check](#app-check)), and only from
  `https://matabar.online/*`. It is public by design and is committed in
  `apps/home`. Read it with
  `gcloud services api-keys get-key-string "$(terragrunt output -raw api_key_name)"`.
- **App Check** for sign-in, enforced ([App Check](#app-check)).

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

## App Check

The second of four pull requests that protect sign-in with Firebase App Check
and reCAPTCHA Enterprise ([#378](https://github.com/matabar/matabar/issues/378);
the APIs and the CI roles came first, in
[Sign-in foundation](sign-in-foundation.md), "App Check prerequisites";
[#379](https://github.com/matabar/matabar/issues/379) adds the client and
[#380](https://github.com/matabar/matabar/issues/380) enforcement). The same
unit manages:

- **A reCAPTCHA Enterprise key** `home-web` (`google_recaptcha_enterprise_key`):
  a score key (`SCORE`) for `matabar.online`, whose subdomains reCAPTCHA allows
  with it. It does not allow all domains, AMP traffic or testing scores. Its id
  is the site key, which is public (it is sent to every browser): output
  `recaptcha_site_key`.
- **A Firebase web app** `home` (`google_firebase_web_app`, `google-beta`), the
  app App Check registers. App Check attests apps, and the project had none.
  `api_key_id` is the `uid` of `home-web`: without it Firebase associates a key
  itself or provisions a new one, and the key Firebase provisioned at
  initialization was unrestricted (see the second-key check above). The apply
  identity cannot delete web apps, so the resource has
  `deletion_policy = "ABANDON"`: a destroy only drops it from state. The app id
  is public: output `web_app_id`. Creating it made Firebase turn on
  `fcmregistrations`, `firebaseappdistribution` and `firebaseinstallations`,
  which `project_services` in `env.hcl` lists since
  [#425](https://github.com/matabar/matabar/issues/425) (see
  [Project identity](project-identity.md)).
- **The web app's reCAPTCHA Enterprise registration**
  (`google_firebase_app_check_recaptcha_enterprise_config`) with the key's site
  key. App Check exchanges the page's reCAPTCHA token for an App Check token,
  calling `firebaseappcheck.googleapis.com` with `home-web`, hence that API in
  the key's list. `token_ttl` is set explicitly to `3600s`, the service default:
  every exchange is a reCAPTCHA assessment (billed past the free monthly tier),
  so a shorter lifetime costs more assessments per visitor, and a longer one
  lets a stolen token be replayed for longer. An hour covers a sign-in visit
  with one exchange.
- **App Check for Authentication** (`google_firebase_app_check_service_config`
  for `identitytoolkit.googleapis.com`), whose `enforcement_mode` is the
  module's `app_check_auth_enforcement_mode`: `UNENFORCED` (the module default)
  collects App Check metrics and rejects nothing, `ENFORCED` rejects client
  requests without a valid App Check token. The unit sets `ENFORCED` (see
  [Enforcement](#enforcement)). Destroying the resource turns App Check off for
  the service.

What each identity may do (custom roles from
[Sign-in foundation](sign-in-foundation.md), "App Check prerequisites"): the
plan identity reads the web app, the two App Check configs and the key
(`planRunReader`); the apply identity creates, reads and updates the web app,
reads and updates the App Check configs, and manages the key (`appCheckAdmin`).
Neither can delete the web app or touch debug tokens.

**No App Check debug tokens.** `google_firebase_app_check_debug_token` keeps the
secret token in state, and nothing needs one: local development and the tests of
`apps/home` run without the real project, because sign-in works only from
`https://matabar.online`. A later need gets its own issue.

**Hosting and `/__/firebase/init.json`.** The Hosting default site's `app_id`
stays unset, so the site is not linked to the new web app. Before the web app
existed, `init.json` answered 404 on `firebaseapp.com` (second-key check above).
If Hosting now serves a configuration there, the only key it can name is
`home-web`, the web app's key. After the apply that creates the web app, check
both:

```bash
curl -sS https://matabar-online-prod.firebaseapp.com/__/firebase/init.json
gcloud services api-keys list --project=matabar-online-prod
```

`init.json` must answer 404 or name `home-web`'s key string, and `home-web` must
be the only key; anything else is handled as in the second-key check above.

App Check web app check, result (2026-12-07): after Deploy applied the web app
([PR 394](https://github.com/matabar/matabar/pull/394)), the owner ran both
commands. `init.json` on `matabar-online-prod.firebaseapp.com` still answers 404
(Firebase Hosting's "Site Not Found"), so it serves no key.
`gcloud services api-keys list --project=matabar-online-prod` lists only
`home-web` (created 2026-12-02). Nothing needed handling. The sign-in page
started sending App Check tokens with
[#379](https://github.com/matabar/matabar/issues/379) (see
[home](../apps/home.md), "Sign-in").

### Enforcement

The last of the four pull requests
([#380](https://github.com/matabar/matabar/issues/380)) sets
`app_check_auth_enforcement_mode = "ENFORCED"` in the unit's inputs, right after
the client ([#379](https://github.com/matabar/matabar/issues/379)) was deployed
and with no monitoring period: the owner is the only user, so there is no
traffic to wait for (owner's decision, 2026-12-07). From then on Identity
Platform rejects the client SDK's requests without a valid App Check token,
among them `CreateAuthUri` and `SignInWithIdp`, which a Google sign-in uses. The
server's calls with the runtime service account (`/api/session`, sign-out and
the account routes) are admin API calls and need no App Check token.

The one unknown is the hosted auth handler (`/__/auth/handler`, proxied from
`firebaseapp.com`): if its own requests carry no App Check token, enforcement
rejects them and sign-in fails. A real Google sign-in answers it, which cannot
be automated, so the owner runs the smoke test below once after the apply.

**Smoke test.** After Deploy applies the change, wait 15 minutes (the time App
Check enforcement can take to reach the service), then on
`https://matabar.online`:

1. Sign in with Google in the popup.
2. Sign out.
3. Sign in again with **Continue in this tab** (block popups for the site, or
   close the popup so the page offers it), then sign out.

Record the result on [#380](https://github.com/matabar/matabar/issues/380).
Account deletion is not tested by deleting the account: its Identity Platform
calls use the runtime service account, which App Check does not affect.

**Rollback.** If any step fails:

1. Revert the enforcement pull request
   ([#426](https://github.com/matabar/matabar/pull/426)'s squash commit on
   `main`, with `git revert`) on a branch named by the convention, for example
   `bugfix/issue-380-revert-app-check-enforcement`, and open a pull request
   titled like `fix(infra): stop enforcing app check for sign-in`. It sets the
   input back to `UNENFORCED` and goes through the normal review and merge flow.
   Do not use GitHub's "Revert" button: its `revert-<n>-...` branch name and
   `Revert "..."` title fail the `branch` and `title` jobs, so `ci` stays red.
2. Deploy applies it after the merge; nothing is changed by hand, in the console
   or with `gcloud`.
3. Allow up to 15 minutes for the change to take effect, then sign in again.

Then stop and report on the issue, and find the supported fix (for example a
handler that sends App Check tokens) before enforcing again.
