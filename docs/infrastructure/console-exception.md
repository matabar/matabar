# The one console exception: Google Auth Platform

Every cloud resource and setting is managed by OpenTofu, and nothing is made or
changed in the Google Cloud console, with one exception, which the owner
accepted on 2026-12-03 ([#67](https://github.com/matabar/matabar/issues/67)).
Google sign-in needs two things that no Google API and no OpenTofu resource can
create, so they are made once in the Google Cloud console, in project
`matabar-online-prod`:

1. **Google Auth Platform configuration** (Branding, Audience, Data access):
   - **Branding**: the app name, user support email, developer contact email,
     home page `https://matabar.online/`, privacy policy
     `https://matabar.online/privacy`, terms `https://matabar.online/terms`, and
     the authorized domain `matabar.online`. Brand verification, if ever wanted,
     is part of this too (it also needs the owner's own Search Console ownership
     of `matabar.online`; see [Sign-in](sign-in.md)).
   - **Audience**: user type External, the publishing status (Testing or In
     production, and the switch between them), and the list of test users while
     in Testing.
   - **Data access**: only the scopes `openid`, `email` and `profile`.
2. **One OAuth 2.0 client**, of type Web application, with JavaScript origin
   `https://matabar.online` and redirect URI
   `https://matabar.online/__/auth/handler`, including rotating its secret (then
   add the new value as a Secret Manager version). Google deletes OAuth clients
   unused for six months; sign-ins keep this one in use.

**Open item (2026-12-03):** the client has two secrets. The first was never
captured, so the owner added a second, which is the one in Secret Manager
(version 1). Once sign-in is confirmed to work, disable and then delete the
first secret on the client in the console; it is part of this exception.

Nothing else may be created or changed in the console. The other hand-run steps
are scripted commands, not console changes, and are documented where they apply:
the bootstrap-tier applies, the one-time `initializeAuth` call and adding the
secret value. [Outside code](outside-code.md) below lists everything else that
is not managed by OpenTofu. Every other resource and setting, including what
uses the client, is code: the Google provider in Identity Platform
(`google_client_id` in the `identity-platform` unit), the Secret Manager secret
that holds the client secret, and its IAM. The client ID is public and
committed. The client secret goes from the console straight into Secret Manager
with `gcloud secrets versions add`, never through the repository (see
[Sign-in](sign-in.md)). The drift plan cannot see the console-made items: a
change to them shows up only as a sign-in failure.

Why no code can do this (checked 2026-12-03, `hashicorp/google` and
`google-beta` 8.12.0):

- **IAP OAuth Admin API** (`google_iap_brand`, `google_iap_client`). Google shut
  the API down on 2026-03-19, and it was closed to new projects from 2026-01-19
  ([IAP deprecations](https://docs.cloud.google.com/iap/docs/deprecations),
  [programmatic OAuth clients](https://docs.cloud.google.com/iap/docs/programmatic-oauth-clients)).
  Provider 8.0.0 removed both resources; its upgrade guide says brands and OAuth
  clients must be configured in the console. It could never have done this job
  anyway. It made only internal brands, which need an organization, and this
  project has none. Its clients were locked to IAP, with no redirect URIs of our
  own.
- **IAM OAuth clients** (`google_iam_oauth_client`,
  `google_iam_oauth_client_credential`). These are for Workforce Identity
  Federation users only, and work "only with Identity-Aware Proxy and Looker".
  Ordinary Google accounts cannot sign in with them. The same Google page sends
  standard OAuth 2.0 client IDs to the console
  ([workforce OAuth apps](https://docs.cloud.google.com/iam/docs/workforce-manage-oauth-app)).
- **Google Auth Platform.** No public API exists for branding, audience,
  publishing status, test users, scopes or standard clients. Google's help pages
  describe only the console
  ([manage OAuth clients](https://support.google.com/cloud/answer/15549257)).
- **Firebase's automatic client.** Firebase creates a client when Google sign-in
  is enabled, but only in its console flow. The public
  `defaultSupportedIdpConfigs` API, and
  `google_identity_platform_default_supported_idp_config`, require a client ID
  and secret supplied by us.

If Google publishes an API for any of these, move that item into code and shrink
this list.
