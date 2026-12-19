# home

The site for `matabar.online`: a Next.js app built with shadcn/ui (components in
`components/ui/`) and run by Bun in a container, with no Node anywhere. Commit
scope: `home`.

`matabar.online` is served by this app as the Cloud Run service `home`
(europe-west4), through domain mappings for the apex and `www`; `www` is
redirected to the apex by the app
([#66](https://github.com/matabar/matabar/issues/66)). The domain mappings and
DNS records are managed under [`infra/`](../infrastructure/index.md).

## Layout

- `app/`: the App Router routes and `globals.css` (which imports `theme.css`:
  Tailwind and the shadcn theme). The root layout wraps the pages in
  `next-themes`' `ThemeProvider`, which sets the `dark` class on `<html>` from
  the system preference; the colour tokens live in `app/theme.css` (see
  [Components and theme](#components-and-theme)), and how the planned docs share
  them is this app's decision in [Docs theme and navigation](docs-theme.md).
  Routes (every page is rendered per request, see
  [Security headers](#security-headers)): `/` (landing page), `/login`,
  `/logout`, `/account` and `/account/welcome`, the API routes under `app/api/`
  (see [Sign-in](#sign-in)), `/privacy` (what sign-in stores, the one session
  cookie, self-service deletion, no contact address by design), `/terms` (terms
  of use). The pages above sit in the `app/(site)` route group, whose layout
  adds the shared chrome from `app/_components/site-chrome.tsx`: a skip link, a
  `<header>` with the plain `matabar.online` link, **Docs**, a theme menu (the
  shadcn dark-mode toggle: an icon button that opens **Light**, **Dark** and
  **System**, set through `next-themes`) and **Sign in** (or, when signed in,
  the display name linked to `/account`, see [Display names](#display-names)),
  and a `<footer>` with the privacy and terms links. Every page has one
  `<main id="main">`. The skip link, the header links and the footer links are
  stock shadcn `Button`s (`asChild` around `next/link`; `ghost` in the header,
  `link` in the footer), and the shell keeps only layout classes. The site says
  "Sign in" and "Sign out" throughout; `/docs` sits outside the group with
  Fumadocs' own header. Unknown addresses get the branded `app/not-found.tsx`
  (status 404, `noindex`, the shared chrome through `SiteShell`, links home, to
  the docs and to sign-in); a failing site page shows `app/(site)/error.tsx` (a
  **Try again** button calling `reset()`, `noindex`), and `app/global-error.tsx`
  is the last resort when the root layout itself fails (light theme only, as it
  replaces the layout). All three are built from shadcn `Empty` and `Button`
  (the 404 and site error pages share `app/_components/status-page.tsx`); the
  pages carry no prompt line. `/register` redirects to `/login` (a temporary
  redirect in `next.config.ts`; there is one sign-in page,
  [#185](https://github.com/matabar/matabar/issues/185)). The two text pages
  share `app/_components/document.tsx` (layout classes only) and the shadcn
  Typography class strings in `app/_components/typography.tsx` (title, date
  line, headings, paragraphs, lists, inline code, links); they are the privacy
  and terms links of the Google OAuth consent screen
  ([#67](https://github.com/matabar/matabar/issues/67)).
  `/.well-known/security.txt` and `/api/csp-report` are described under
  [Security headers](#security-headers). `/docs` renders this documentation (see
  [Docs](#docs)).
- Link previews and crawlers
  ([#187](https://github.com/matabar/matabar/issues/187)): `app/layout.tsx` sets
  `metadataBase` (`https://matabar.online`), the site name, the description and
  `twitter:card=summary_large_image`; `app/opengraph-image.tsx` (`next/og`, the
  font bundled with it, no network or native module) draws the plain 1200x630
  title card (the site name, black on white) used by every page; `app/icon.svg`
  (a lowercase `m` on a near-black square), `app/apple-icon.png` (180x180) and
  `app/favicon.ico` (16, 32 and 48 px) are plain files, regenerated with
  `bun --bun run apps/home/scripts/generate-icons.tsx` (the same mark, rendered
  by `next/og`). `app/robots.ts` allows everything except `/account`, `/logout`
  and `/api/`, and names the sitemap; it does not block `/docs`.
  `app/sitemap.ts` lists the paths in `sitePages` in `lib/site.ts`, then every
  `/docs` page, read from the Markdown files under `docs/` (`docsPages` in
  `lib/docs-markdown.ts`), so a new docs file is listed without an edit here.
  Next.js merges metadata one level deep, so a page that sets `openGraph` or
  `twitter` repeats the fields it keeps (`documentMetadata` and the home page
  do). The description is a placeholder until
  [#186](https://github.com/matabar/matabar/issues/186).
- `lib/`: `site.ts` (address, name, description, sitemap pages) and server code
  for sign-in (`auth/`: the session cookie code, see
  [Session cookie](#session-cookie); `auth/session.ts`: the session and
  revocation check logic, independent of Next.js; `identity-toolkit.ts`: the
  Identity Platform admin calls; `server.ts`: the per-process instances and the
  development user; `firebase-config.ts`: the public client configuration), for
  accounts (`db/`: the data layer, see [Data](#data); `profiles/`: the display
  name rules, session validity and the photo's state, see
  [Display names](#display-names); `account/`: the account handlers (the photo
  refresh at sign-in, the account POSTs, the photo and its upload), logout, what
  the header and the account pages see, and the ordered deletion, see
  [Account deletion](#account-deletion); `photos/`: the profile photo pipeline,
  the Google photo fetch (`google.ts`), the upload's size and type checks
  (`upload.ts`) and the cropper's arithmetic, shared with the browser
  (`framing.ts`), see [Profile photos](#profile-photos); `errors.ts`: what a log
  line may say about an error), and for the security headers
  (`security-headers.ts`, `csp-report.ts`, `security-txt.ts`), and for the docs
  (`docs-source.ts`, `docs-markdown.ts`).
- `components/ui/`: the shadcn/ui components (`Button`, `Alert`, `Card`,
  `Field`, `Input`, `Label`, `Checkbox`, `Separator`, `Dialog`, `Slider`), added
  with the shadcn CLI from `components.json`; see
  [Components and theme](#components-and-theme).
- `source.config.ts`: the global Fumadocs MDX options for [Docs](#docs).
- `tests/`: `bun test` tests.
- `next.config.ts`: `output: "standalone"`, a permanent redirect from
  `www.matabar.online` to the apex (host match, path and query kept;
  `image-smoke.sh` checks it), the `/__/auth/*` proxy to Firebase (see
  [Sign-in](#sign-in)), the static security headers (see
  [Security headers](#security-headers)), Next.js image optimisation off (the
  pages have no images to optimise; `lib/photos` uses `sharp` directly), wrapped
  by Fumadocs MDX's `createMDX`. `typescript.ignoreBuildErrors` is on because
  `typecheck` is the one type check (see [Checks](#checks)).
- `proxy.ts`: the Next.js proxy (formerly middleware); it sets the Content
  Security Policy with a fresh nonce on every request (see
  [Security headers](#security-headers)).
- `Dockerfile`: two Bun stages (`oven/bun:1.4.5-slim`, the same Bun as the dev
  shell, which `flake.lock` pins); the build context is the repository root. The
  image listens on `PORT` (8080) and runs as the non-root `bun` user.
- `scripts/check-bun-tag.sh` and `scripts/image-smoke.sh`: what the `image`
  target runs, in that order; `image-smoke.sh` also runs
  `scripts/photo-smoke.ts` inside the container (see
  [Profile photos](#profile-photos)).

## Sign-in

Google sign-in through GCP Identity Platform
([#67](https://github.com/matabar/matabar/issues/67)). The session cookie and
how it is verified are described in [Session cookie](#session-cookie); the
Identity Platform unit, the API key and the owner steps in
[infrastructure docs](../infrastructure/sign-in.md).

| Route                                | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /login?return=<url>`            | "Continue with Google": the Firebase JS SDK signs in in a popup (in-memory persistence, nothing kept in the browser), posts the ID token to `/api/session`, then goes to the welcome step, `/account/welcome?return=…`. When the popup fails for any reason except a refused session (blocked, unsupported or closed early, as often in in-app browsers), the status line offers **Continue in this tab**, a full-page redirect sign-in that comes back to the same `/login?return=…` (see "Redirect fallback" below). Signed-in visitors go straight to `return` (to the welcome step first when they have no profile), judged by the account pages' check (`accountView`, which asks Identity Platform), not the header's, so a revoked cookie the header still shows as signed in gets the sign-in instead of a redirect loop with `/account`. When `return` is present, a `role="status"` shadcn `Alert` says why the visitor is here ("Sign in to see your account." for `/account`, "Sign in to continue." otherwise); it is chosen from a fixed list by the checked return path, and the query text is never shown. The first sign-in creates the account. |
| `POST /api/session`                  | JSON `{ idToken }`. Exchanges it for a 14-day session cookie (`createSessionCookie`) and sets it host-only on `matabar.online` (expiring the old domain-wide cookie). Rejects a request whose `Origin` is not `https://matabar.online` (403), and a sign-in older than five minutes (`auth_time`, 401). Refreshes the [Google photo](#profile-photos) while the photo source is `google`, holding the answer for at most 2 seconds; a failure never fails the sign-in.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `GET /logout?return=<url>`           | A confirmation page with a "Sign out" form (a state change, so not a plain link).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `POST /api/logout`                   | Form field `return`. Checks `Origin`, then signs out everywhere: revokes the user's sessions (`accounts:update` with `validSince` now) and writes `sessionsValidSince` into the profile, so other browsers stop showing it at their next request (either write may fail; it is logged by status). Clears the cookie (and the old domain-wide one), sends `Clear-Site-Data: "cache"` and redirects to `return`. A running deletion of the account is finished.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `GET /account`                       | The display name form (**Save**, posting to `/api/account/name`; a refused name comes back as `?error=empty` or `?error=too-long`, a saved one as `?saved=name`), the photo section (the photo or initials, an upload form, **Use my Google photo** and **Remove photo**; see [Profile photos](#profile-photos)), the email address from the session cookie, a **Sign out** button (a form posting to `/api/logout`) and, in a `Card`, **Delete account** (a form with a required shadcn `Checkbox` that posts `confirm=delete`; it is a Radix button, so deleting needs JavaScript, unlike the name form); each section is a shadcn `Card` and a saved name shows in an `Alert` with `role="status"`. It checks the session like a POST (below); signed-out visitors go to `/login?return=…/account`, a session without a profile to the welcome step, and an account whose deletion stopped part way sees one button to finish it.                                                                                                                                                                                                                              |
| `GET /account/welcome?return=<url>`  | The name step after every sign-in; it only reads. With a profile it goes straight on to the checked `return`; without one it asks "What should we call you?" with the Google name filled in (cleaned and cut to 40 clusters), says that continuing also keeps a copy of the Google photo, and **Continue** posts to `/api/account/profile`. Signed-out visitors go to `/login`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `POST /api/account/profile`          | Form fields `displayName` and `return`. Creates the profile (Firestore `create`), stores the [Google photo](#profile-photos) (a failure only leaves initials) and goes to the checked `return`. A profile that exists already (a double submit) is left as it is; a refused name goes back to the welcome step with `error`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `POST /api/account/name`             | Form field `displayName`. Changes the display name and goes back to `/account`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `POST /api/account/photo/google`     | **Use my Google photo**: fetches the Google photo now and makes `google` the source again. Counted against the daily limit; comes back to `/account#photo` with `?saved=photo`, `?error=photo-limit` or `?error=photo-google`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `POST /api/account/photo/remove`     | **Remove photo**: the source becomes `none`, the photo is deleted, and the site shows initials. Never limited; comes back with `?saved=photo-removed`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `POST /api/account/photo`            | A multipart form with the file in `photo` and, from the [cropper](#cropping-and-turning), its framing fields: stores an [uploaded photo](#uploads) and makes `upload` the source. Counted against the daily limit; comes back to `/account#photo` with `?saved=photo` or an `error` code (`photo-limit`, `photo-too-big`, `photo-missing`, `photo-heic`, `photo-type`, `photo-pixels`, `photo-unreadable`, `photo-busy`, `photo-slow`, `photo-framing`, `photo-small-crop`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `GET /api/account/photo?v=<version>` | The signed-in person's own photo (no uid in the address), after the cookie and `sessionsValidSince` checks; 404 otherwise. See [Profile photos](#profile-photos).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `POST /api/account/delete`           | Form field `confirm=delete`. Runs the [deletion steps](#account-deletion), clears the cookie, sends `Clear-Site-Data: "cache"` and goes to `/?deleted=1`. A failed step keeps the cookie and answers 502. Posting again resumes; once step 1 has written the marker, so do the other account POSTs, logout, the header (any page in the `(site)` group and the 404 page) and the account pages. If step 1 itself fails, nothing was deleted and only posting again starts it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

Every account POST (`/api/account/*`) goes through `accountPost` in
`lib/account`: it checks `Origin`; finishes the account's deletion instead if
one is running; checks the session is not revoked (`accounts:lookup`: the user
exists, is not disabled, and `auth_time` is not before `validSince`) and that
the profile's `sessionsValidSince` is not after `auth_time`. A session that
fails a check only loses its cookie and goes to `/login`; a failed database or
Identity Platform call answers 502 and is logged by status only.

Every `return` goes through `safeReturnUrl`: only `https://` addresses on
`matabar.online` itself (no subdomain), anything else gives the home page. There
is no "who am I" endpoint: `GET /api/me` was removed with the subdomain cookie
([#301](https://github.com/matabar/matabar/issues/301)) and answers 404.

- **Browser method.** `authDomain` is `matabar.online`, and `next.config.ts`
  proxies `/__/auth/*` to `matabar-online-prod.firebaseapp.com`, as in option 3
  of Firebase's
  [redirect best practices](https://firebase.google.com/docs/auth/web/redirect-best-practices).
  The popup and its storage are first-party, so sign-in works with third-party
  storage blocked, and Google shows `matabar.online`. The OAuth client's
  redirect URI is `https://matabar.online/__/auth/handler`.
  `/__/firebase/init.json` is deliberately not proxied: the helper fetches it,
  and with Next's 404 it always uses the key the page passes (`home-web`), never
  a project default key. The proxy forwards the browser's request headers,
  cookies included, to `firebaseapp.com` (Google); a signed-in visitor never
  reaches `/login`, so the session cookie is rarely among them.
- **Redirect fallback.** Sign-in starts in a popup; the redirect is only the
  fallback, never chosen up front by browser or device
  ([#192](https://github.com/matabar/matabar/issues/192)). After a popup failure
  other than a refused session, the page shows **Continue in this tab**. It is
  also offered while the popup is still pending, as a secondary "Popup didn't
  open?" link after 1.5 seconds (`OFFER_REDIRECT_AFTER_MS`): the SDK reports a
  closed popup only after about 10 seconds on desktop (up to about 18 on
  mobile), and the grace period keeps the link from flashing for a normal
  sign-in. The popup stays first; once the visitor switches, a late popup result
  or `auth/popup-closed-by-user` is ignored, so only the redirect continues. The
  button calls `signInWithRedirect` through the same first-party helper: Google
  sends the visitor to `/__/auth/handler`, which returns to the same
  `/login?return=…` address. That page renders `return` through `safeReturnUrl`
  again, and on load `getRedirectResult` reads the pending result (kept by the
  SDK in this tab's `sessionStorage` on `matabar.online`, so blocked third-party
  storage does not matter), exchanges the token and goes to `return`. A
  `matabar:sign-in-redirect` mark in `sessionStorage`, holding no data, only
  makes the returning page show "Signing in…". The steps live in
  `app/(site)/login/sign-in-flow.ts`, free of React and Firebase so the tests
  drive them with fakes. Under the [security headers](#security-headers) it
  needs nothing new: the redirect is a top-level navigation within the site, the
  handler and the iframe sit under the excluded `/__/auth/`, and the page itself
  uses the same script, frame and API sources as the popup. Only a real Google
  sign-in on `matabar.online` proves it end to end.
- **Public configuration.** `lib/firebase-config.ts` holds the API key
  `home-web`, the web app's `appId` and the reCAPTCHA Enterprise site key. All
  are public by design: the key is restricted to the APIs sign-in needs and to
  `https://matabar.online/*`, and the site key allows only `matabar.online`.
- **App Check.** The sign-in page starts Firebase App Check with
  `ReCaptchaEnterpriseProvider` and automatic token refresh before
  `initializeAuth` (`app/(site)/login/firebase-auth.ts`;
  [#379](https://github.com/matabar/matabar/issues/379)), so the Auth SDK sends
  an `X-Firebase-AppCheck` header with its Identity Platform requests, in the
  popup and the redirect flow alike. Identity Platform enforces it
  ([#380](https://github.com/matabar/matabar/issues/380)): if App Check cannot
  start, Auth still starts without it, and if a token cannot be fetched the SDK
  sends a placeholder, but Identity Platform now rejects both, so sign-in then
  fails with an error instead of going through unverified. The SDK is imported
  only by the sign-in component, so it is loaded by `/login` alone and the
  [JavaScript budget](#javascript-budget) pages do not grow (a tab that leaves
  `/login` by a client-side link keeps it running until a reload; see
  [Security headers](#security-headers)). reCAPTCHA shows its badge there, as
  Google's terms require, and the privacy page says what it collects. There is
  no App Check debug token for local development: local runs never reach the
  real project (see below), and a debug token would be a secret in state
  ([infrastructure docs](../infrastructure/sign-in.md), "App Check").
  `/api/session` does not verify an App Check token itself: it accepts only a
  fresh Identity Platform ID token, which, with App Check enforced, only a
  request with a valid App Check token can obtain.
- **No key, no secret at runtime.** The server calls the Identity Platform admin
  API with an access token from the Cloud Run metadata server, as the runtime
  service account. Its custom role `homeAuthUsers` allows creating sessions and
  reading, updating (revoking) and deleting users, nothing else.
- **Logs.** Failures log the operation and HTTP status only: never a token, a
  cookie or an email address. Cloud Run's request log keeps every URL, so it
  records Google's redirect to `/__/auth/handler`, including its one-time
  authorization code (used at once and useless afterwards).
- **Sign-in only on `matabar.online`.** Identity Platform's only authorized
  domain and the API key's only referrer are `https://matabar.online`, so
  sign-in cannot work from a local server or a preview.

### Local development without real credentials

```bash
cd apps/home && HOME_DEV_USER="Ada" bun --bun run next dev
```

`HOME_DEV_USER` signs every request in as a fake user with that name (only under
`next dev`; a production build ignores it), so signed-in pages can be built
without Google. With it, the admin calls (revoke, lookup, delete) are no-ops,
and the [data layer](#data) is the in-memory one, emptied when `next dev` stops,
so the welcome step, name changes, logging out and deleting the account can be
clicked through locally. `/api/logout` and `/api/account/*` accept posts from
`http://localhost:$PORT` (3000 by default) in development. Without
`HOME_DEV_USER` you are signed out; "Continue with Google" fails locally by
design.

## Session cookie

The code is in `apps/home/lib/auth/` (it began as a separate package and was
folded into the app because `home` is its only user). After a Google sign-in
through GCP Identity Platform, the app sets an Identity Platform **session
cookie** named `__Host-matabar-session` with
`Path=/; HttpOnly; Secure; SameSite=Lax`, no `Domain`, and a lifetime of 14
days. It is host-only: browsers send it to `matabar.online` alone, never to a
subdomain ([#301](https://github.com/matabar/matabar/issues/301)). `lib/auth`
checks it locally: the RS256 signature against Google's published certificates
(cached for the `max-age` Google sends, at least five minutes; an unknown key id
refetches at most once a minute; a failed fetch keeps the last good keys), the
issuer `https://session.firebase.google.com/matabar-online-prod`, the audience,
the expiry, the issue time and the sign-in time (5 seconds of clock skew
allowed). The design is in [#64](https://github.com/matabar/matabar/issues/64).

It is framework-neutral: everything takes a standard web `Request`. Its only
dependency is [`jose`](https://github.com/panva/jose). `createAuth()` (one
instance per process, it caches keys) gives `getUser(request)`, a `User | null`,
and `requireUser(request)`, a `User` or a 303 to `/login?return=<this address>`.
A `User` has `uid`, `email`, `emailVerified`, `name`, `picture`, `authTime`,
`issuedAt` and `expiresAt`. Missing, malformed, expired, tampered or foreign
cookies all give `null`. A second app that needs it extracts the folder into a
package again.

- **Revocation.** Local verification cannot see that a session was revoked until
  the cookie expires. Logging out revokes all of the user's sessions
  (`validSince`), but this app keeps accepting a copied cookie until it expires.
  Before a sensitive action, check revocation server-side:
  `currentUnrevokedUser` in `lib/auth/session.ts` does this for every account
  POST and the account pages, through `lib/account` (its runtime account has the
  custom role `homeAuthUsers`). The header calls Identity Platform only for a
  cookie that has no profile; otherwise it reads the profile, whose
  `sessionsValidSince` logout sets (see [Display names](#display-names)).
- **Cookie tossing.** The `__Host-` prefix makes browsers refuse the name with a
  `Domain` attribute, so no subdomain can set or overwrite the session cookie
  for `matabar.online`.
- **The old cookie.** Until #301 the cookie was `__Secure-matabar-session` with
  `Domain=matabar.online`. It is never read, so everyone signed in then was
  signed out once; sign-in and sign-out also send a `Set-Cookie` that expires it
  on that domain (`clearedLegacySessionCookie`).
- **Creating cookies.** Only this app creates and clears them (`sessionCookie`,
  `clearedSessionCookie`); account deletion clears both cookies too.
- **Return addresses.** `safeReturnUrl(value, domain)` accepts only `https://`
  addresses on the domain itself (or a path such as `/account`), with no
  credentials or port; anything else gives the home page, so there is no open
  redirect. `loginUrl(returnTo, config)` builds the login address with a checked
  `return`; `publicUrl(request)` is the address the visitor asked for (TLS ends
  before the app on Cloud Run, so `request.url` says `http:`).

The tests are in `apps/home/tests/auth/`; they sign tokens with a key pair
generated per run, standing in for Google's, and cover valid, missing,
malformed, expired, tampered, wrongly signed, unsigned, foreign-project and
ID-token cookies, the old cookie being ignored, the login redirect, the
return-address checks (subdomains refused), the cookie attributes and the old
cookie expired on sign-in and sign-out, and key caching and rotation.

## Data

`lib/db` is the only code that reaches the database: the Firestore `(default)`
database in `europe-west4` ([Firestore](../infrastructure/firestore.md)), read
and written only by the server as `home-run`. It holds one small interface per
collection, `profiles/{uid}` and `photos/{uid}` (`lib/db/types.ts` has the
fields), and two implementations:

- `firestore.ts`, for the site: `@google-cloud/firestore` in REST mode
  (`preferRest: true`, so no gRPC under Bun), loaded on the first call so pages
  that never reach the database do not pay for it at start-up, and kept out of
  the Next.js bundle (`serverExternalPackages`), because bundled its REST mode
  fails to encode writes.
- `memory.ts`, for `bun test` and for `next dev` with `HOME_DEV_USER`. There is
  no Firestore emulator, because it needs Java and the Node-based Firebase CLI.
  It keeps what the code relies on: values are copied in and out, undefined
  fields are dropped, `create` fails on an existing document
  (`AlreadyExistsError`), a transaction reads before it writes
  (`ReadAfterWriteError`), applies all its writes or none, and runs again (five
  times in all) when a document it read changed before it committed.

`profiles/{uid}` holds the display name, `sessionsValidSince`, `createdAt` and
`updatedAt` ([Display names](#display-names)) and the photo's state,
`photoSource`, `photoVersion` and `photoChanges`
([Profile photos](#profile-photos)), or the deletion marker while an account is
deleted; `photos/{uid}` holds the photo itself. Logs name the operation and
status only (`lib/errors.ts`), never a token, name, email address, uid or
document path.

## Display names

Each account has a display name, shown only to its owner, in the header and on
`/account` ([#305](https://github.com/matabar/matabar/issues/305)). The rules
are in `lib/profiles`: the name is normalised to NFC, C0 and C1 controls (and
DEL), U+200E, U+200F, U+202A to U+202E and U+2066 to U+2069 are removed, so a
name can neither hide text nor reverse the page around it, and it is trimmed;
the joiners U+200C and U+200D stay, because emoji and some scripts need them. It
must then have 1 to 40 grapheme clusters, counted with `Intl.Segmenter`, so an
emoji or a letter with its marks counts once (input over 1,000 code units is
refused first). It is rendered as escaped text with `dir="auto"` (in the header
inside `<bdi>`, as the text of the `/account` link), never as markup or an
address, so a Hebrew name reads right to left.

- **Welcome step.** After every sign-in, `/login` continues to
  `/account/welcome`, which goes straight on for a person with a profile and
  shows the name step otherwise. Nothing is stored before **Continue**.
- **Errors.** A refused name comes back to its page as an error code in the
  query, never the name itself. The page shows the reason under the field in a
  shadcn `FieldError` (`role="alert"`), ties it to the field with
  `aria-describedby` and `aria-invalid`, and the field takes the focus through
  `autofocus`, so it works without JavaScript. The field has no `maxlength`,
  which would count code units.
- **Header.** It verifies the cookie locally and reads the profile (one point
  read per signed-in page, which also gives the photo's version, so the header
  shows the photo or initials beside the name without another read, shared
  through React's `cache` with a page that also asks for the header's view;
  `/account` and `/account/welcome` read the profile again for their own view,
  and also call `accounts:lookup`). A profile shows its name; a cookie signed in
  before the profile's `sessionsValidSince` is shown signed out. Without a
  profile it asks Identity Platform: a live account shows **Account** (before
  the welcome step), a deleted or revoked one is shown signed out. A deletion
  marker finishes the deletion first. A failed read shows **Account** rather
  than break the page. A server component cannot set cookies, so the header does
  not clear a stale cookie; the next sign-in, logout or account POST does.
- **Sign out everywhere.** `/api/logout` writes `sessionsValidSince`, so other
  browsers stop showing the name at their next request, and their POSTs are
  refused even if the Identity Platform revocation failed.

## Profile photos

Every profile photo, whether from Google or an upload, goes through one
pipeline, `encodePhoto` in `lib/photos`
([#306](https://github.com/matabar/matabar/issues/306)); nothing else in the app
touches `sharp`. The Google photo
([#307](https://github.com/matabar/matabar/issues/307), below) is the first
source; uploads ([#308](https://github.com/matabar/matabar/issues/308)) and
cropping and turning before saving
([#309](https://github.com/matabar/matabar/issues/309)) build on it.

- **Input.** JPEG, PNG and WebP only: every other libvips loader is blocked for
  the process (`sharp.block`), so SVG, PDF, TIFF, HEIF, GIF and the rest never
  reach a decoder, whatever the bytes claim. Inputs over 25 megapixels
  (`MAX_INPUT_PIXELS`) are refused from the header, before decoding; only the
  first frame of an animated image is read; libvips' default `failOn: warning`
  refuses damaged data.
- **Steps.** The EXIF orientation is applied, then clockwise quarter turns, then
  a square crop measured in the turned image (the centre square by default; one
  that is not a whole-pixel square inside the image is refused, and a person's
  framing is checked as in [Cropping and turning](#cropping-and-turning)), then
  a resize to 256 x 256 and a WebP encode (quality 82). Nothing is kept from the
  input but pixels: no EXIF (so no GPS position), XMP or ICC profile, and
  colours are converted to sRGB. A refusal is a `PhotoError` whose reason is
  `unreadable`, `too-large`, `bad-crop` or `small-crop`, never the input.
- **One at a time.** `sharp.cache(false)` and `sharp.concurrency(1)` are set
  once per process, and calls on one instance wait for each other, so an
  instance holds at most one decoded photo.
- **Memory.** Measured in the built image with 25-megapixel inputs: the encode
  itself raises a process's peak memory by 25 MiB (baseline JPEG unturned) to
  245 MiB (WebP with a quarter turn; a progressive JPEG with orientation 6 needs
  150 MiB). The server holds about 155 MiB after serving pages, and the
  Firestore client adds about 75 MiB once loaded, which would leave under 30 MiB
  of 512 MiB; the `home` service therefore has 1 GiB
  ([Cloud Run service](../infrastructure/cloud-run-service.md)).
- **Storage.** The photo goes into `photos/{uid}` as its bytes and a `version`
  number, apart from the profile so that profile reads stay small. Every write
  (`storePhoto` and `removePhoto` in `lib/profiles`) runs in a transaction that
  reads `profiles/{uid}` and writes only when it is no deletion marker, so it
  cannot land after step 1 of [Account deletion](#account-deletion).
- **In the image.** `sharp`'s prebuilt native binaries (`@img/sharp-linux-x64`
  with its libvips) are installed by `bun install --ignore-scripts` from
  `bun.lock` and traced into the standalone output. The `image` check copies
  `lib/photos/index.ts`, the `lib/photos/framing.ts` it imports and
  `scripts/photo-smoke.ts` into the running container, links the image's own
  `sharp` next to them and re-encodes a 3 x 2 JPEG with orientation 6 and a GPS
  directory into a 256 x 256 WebP without metadata.

### The Google photo

The profile's photo state is three fields
([#307](https://github.com/matabar/matabar/issues/307)): `photoSource`
(`google`, `upload` or `none`; a profile without it is `google`), `photoVersion`
(the `version` of `photos/{uid}`, left out while none is stored) and
`photoChanges` (the UTC day and how many counted changes it saw).

- **Address.** The photo comes from the `google.com` entry of `providerUserInfo`
  in `accounts:lookup`, which Google updates at each sign-in. Never the
  top-level `photoUrl` or the cookie's `picture`: both are copied once and never
  refreshed.
- **Fetch.** `lib/photos/google.ts` fetches only `https://` on a subdomain of
  `googleusercontent.com` (default port, no user name), asks for 256 px
  (`=s256-c` replaces Google's size options), follows no redirect (anything but
  200 is refused), refuses a declared or streamed body over 1 MB, and gives up
  after 2 seconds for headers and body together, even if the fetch ignores its
  abort signal. The bytes then go through `encodePhoto` like any photo. The
  server fetches, so Google sees the site, not the visitor's browser. Failures
  are logged by reason (`google photo: timeout` and so on), never the address.
- **When.** At the welcome step's **Continue** (after the profile is created; a
  failure leaves initials), in `POST /api/session` while the source is `google`
  (the answer waits at most 2 seconds, and a failure is only logged), and on
  **Use my Google photo**. A sign-in stores the photo only if it changed (the
  same bytes keep the version and the browser's cached copy).
- **Never over a choice.** A sign-in's store re-reads the profile in its
  transaction and writes only while the source is still `google`, so an upload
  or a removal made meanwhile always wins.
- **Daily limit.** At most 20 Google switches and uploads
  (`PHOTO_CHANGES_PER_DAY`) a UTC day, checked before the fetch and again in the
  transaction that counts it. Sign-in refreshes are not counted, and **Remove
  photo** is never limited.
- **Serving.** `GET /api/account/photo?v=<version>` verifies the cookie locally
  and checks the profile's `sessionsValidSince`, like the header, then serves
  the owner's own `photos/{uid}` (no uid in the address, so nobody else's) as
  `image/webp` with `nosniff`, `Content-Security-Policy: default-src 'none'`
  (with `frame-ancestors 'none'`; set by `proxy.ts`, see
  [Security headers](#security-headers)) and `Cache-Control: private`: a year
  and `immutable` when `v` is the stored version, `no-cache` otherwise. A new
  version is the time in milliseconds (or one more than the last), so a changed
  photo has a new address. No profile, a deletion marker, a stale session or no
  photo answer 404. The `img-src` of the site policy does not change: the photo
  is `'self'`.
- **Shown.** The photo and the initials are the shadcn `Avatar` (`AvatarImage`,
  `AvatarFallback`) at its stock sizes: the header shows the photo beside the
  name (`alt=""`, since the name follows as text), or the initials (the first
  cluster of the first two words, `aria-hidden`) when there is none or while the
  photo loads, because Radix loads the image in the browser; `/account` shows it
  larger (`size="lg"`) with the [upload form](#uploads) and the two buttons,
  plain forms that work without JavaScript.

### Uploads

**Upload photo** on `/account`
([#308](https://github.com/matabar/matabar/issues/308)) is a plain multipart
form (`accept="image/jpeg,image/png,image/webp"`, so it works without
JavaScript) that posts the file as `photo` to `POST /api/account/photo`;
`uploadAccountPhoto` in `lib/account` handles it, with the size and type checks
in `lib/photos/upload.ts`. In order:

1. **Account.** The `Origin` check, then the checks of every account POST (a
   running deletion finished, `currentUnrevokedUser`, `sessionsValidSince`),
   before any of the body is read.
2. **Daily limit.** An upload is a counted change, so the limit is checked
   before the body is read, and again in the transaction that stores it.
3. **One place of two.** An instance reads, encodes and stores at most two
   uploads at once (`MAX_UPLOADS_IN_FLIGHT`, an in-process count). Each holds up
   to about three copies of its file (the body, the parsed file and its bytes,
   about 30 MiB) while it waits for the one-at-a-time encode, and Cloud Run
   sends an instance up to 80 requests at once; the daily limit is only counted
   when a photo is stored, so it cannot stop parallel uploads. A third is
   refused with `photo-busy` before its body is read, which keeps the worst case
   near 60 MiB beside one encode, inside the 1 GiB of the service. The cost: two
   uploads that send slowly hold both places, and other uploads on that instance
   get `photo-busy` until they finish. The read deadline (next step) bounds that
   to 90 seconds at a time.
4. **Size.** A declared `Content-Length` over the limit is refused without
   reading. Otherwise the body is read only up to the limit, so a chunked body
   with no length is cut off there; the multipart form is parsed only once the
   whole body is in memory and under it. The whole body must arrive within 90
   seconds (`UPLOAD_READ_TIMEOUT_MS`, 10 MiB at about 1 Mbit/s), or the upload
   is refused with `photo-slow`; a body that is not a multipart form is
   cancelled unread (`photo-missing`); a read that fails (the browser stopped
   sending) is logged as `aborted` and answered like a missing file. The file
   may be at most 10 MiB (`MAX_UPLOAD_BYTES`); the body may be 64 KiB more, for
   the multipart framing. An answer given before the body was read (no session,
   the limit, no place) reads and drops it up to the same limit, so the browser,
   which may not read an answer while still sending, gets it.
5. **Type.** JPEG, PNG and WebP by their first bytes, whatever the file name or
   the declared type; HEIC and HEIF (`ftyp` with a HEIC brand, the iPhone camera
   format) get their own message, and anything else is refused.
6. **Framing.** The cropper's fields, all of them or none
   ([Cropping and turning](#cropping-and-turning)): none (an upload without
   JavaScript) means the centre square; some missing, any sent twice or as a
   file, any that is not a whole decimal number up to 1e9, or a turn that is not
   a quarter turn is refused with `photo-framing`. Values up to 1e9 outside the
   photo are clamped at the encode.
7. **Encode.** `encodePhoto` with that framing or the centre square
   ([Profile photos](#profile-photos)): its 25-megapixel limit and its loader
   block apply as to any photo, and nothing of the file but pixels is kept.
8. **Store.** `storePhoto` with `upload`: one transaction reads the profile,
   writes nothing when it is a deletion marker (the deletion is finished
   instead), checks and counts the daily limit, and sets the source to `upload`,
   which no sign-in refresh replaces.

Every refusal comes back to `/account#photo` with its `error` code and is logged
by reason only (`photo upload: heic` and so on); only a failing database or
Identity Platform answers 502. Nothing of an upload is written before step 8, so
a refused or failed upload leaves the stored photo as it was. The terms say an
uploaded photo must be yours to use and lawful, and the privacy page says that
only the re-encoded square is kept.

### Cropping and turning

With JavaScript, **Upload photo** first opens a cropper
([#309](https://github.com/matabar/matabar/issues/309)), the client component
`PhotoUploadForm` (`app/(site)/account/photo-upload-form.tsx`), used on
`/account` only and built without a library; its arithmetic is
`lib/photos/framing.ts`, which the server shares.

- **Dialog.** The stock shadcn `Dialog` (`components/ui/dialog.tsx`, controlled
  by the form) draws the photo on a `<canvas>` from `createImageBitmap` (with
  `imageOrientation: 'from-image'`, so the browser applies the EXIF orientation;
  a copy at most 2048 px on its longest side is drawn), behind a square frame
  with a round preview. No `blob:` address is made, so the policy's `img-src`
  stays `'self'` and `data:`, which a test checks.
- **Controls.** **Rotate left** and **Rotate right** turn in quarter turns,
  keeping the same part of the photo in the frame, and a polite live region says
  the new angle. Drag (one pointer), pinch (two), the wheel and the **Zoom**
  `Slider` (shadcn, in a labelled `Field`) move and zoom; on the focused canvas
  the arrow keys move and + and - zoom. Zoom runs from the whole short side (1,
  where the frame cannot leave the photo) to a 64 px square (`MIN_CROP_SIZE`),
  and moving stops at the photo's edges. Escape or **Cancel** closes the dialog
  and the focus returns to **Upload photo**.
- **Posting.** **Save photo** adds hidden fields to the same form and submits
  it, so the original file goes with them and the answer is the usual redirect:
  `rotate` (0, 90, 180 or 270), `cropX`, `cropY` and `cropSize` (the square in
  the turned photo, whole pixels) and `width` and `height` (the photo as the
  browser measured it after the EXIF orientation, before the turn). Choosing
  another file drops them, also while the photo is being read or the dialog is
  open (the dialog closes and a framing is only ever posted with the file it was
  made on), and another press of **Upload photo** while the photo is still being
  read is ignored. A file over 10 MiB, one that is not a JPEG, PNG or WebP by
  its first bytes (the server's own `sniffImage`, so a HEIC that Safari could
  decode is not framed first), one over 25 megapixels once decoded
  (`MAX_INPUT_PIXELS`, which lives in `lib/photos/framing.ts` so the browser
  bundle holds no `sharp`), or one the browser cannot read, is posted without
  them, and the server answers with its own message.
- **Server.** `resolveFraming` compares `width` and `height` with sharp's own
  reading after the EXIF orientation: a mismatch (a browser that read the photo
  differently) keeps the turn and uses the centre square of the turned photo.
  The check cannot catch a misreading that keeps the dimensions: a browser that
  ignored EXIF orientations 2, 3 or 4, or any orientation of a square photo,
  passes it, and the saved photo is then turned or mirrored from what the
  cropper showed; asking for the orientation explicitly is the defence. A square
  under 64 px, or under the short side when the photo is smaller, is refused
  with `photo-small-crop`; a larger one is cut to the short side and moved
  inside the photo. Then the orientation, the turn and the square are applied as
  for any photo. Nothing of the framing is stored.

## Account deletion

`lib/account` runs a deletion as ordered steps and stops at the first that
fails, logging the step's name and the error's status. The response keeps the
cookie, so posting again runs every step from the start; each step therefore
succeeds when its work is already done. The steps:

1. **Profile and photo.** In one transaction, the profile becomes a marker,
   `{deleting: true}` with no `expireAt`, and `photos/{uid}` is deleted, so the
   name and the photo are erased first. An existing marker is kept as it is; the
   photo is deleted on every run. While the marker exists, every request of the
   account (any account POST, the header, the account pages, logout) runs the
   steps again from here, and `create` of a new profile fails on it.
2. Each other kind of stored data adds its step here, with a test, in the pull
   request that stores it.
3. **Identity Platform user.** Deletes the user and ends every session; when the
   call fails it counts as done if the user is gone (a timeout can hide a
   deletion that went through), and a marker that already has `expireAt` skips
   it. From here no new request can create a profile, because every POST needs
   `currentUnrevokedUser`.
4. **Deletion marker.** Sets `expireAt` on the marker, one hour from now
   (`MARKER_LIFETIME_MS`), and leaves it for the TTL policy on
   `profiles.expireAt` ([Firestore](../infrastructure/firestore.md)), which
   removes it, usually within a day. It is not deleted at once, so a request
   that passed its checks before step 3 (a welcome step's Continue in another
   tab) and creates the profile late still fails on it; it holds nothing
   personal. An `expireAt` already set is kept. The marker has no `expireAt`
   before step 3 succeeds, so it cannot expire while the sign-in record remains.

The finished deletion clears the cookie and sends `Clear-Site-Data: "cache"`,
which also drops the browser's cached copy of the photo.

## Security headers

Every response except the Firebase helper under `/__/auth/` and the redirects in
`next.config.ts` (see "HSTS preload" below) carries these headers
([#194](https://github.com/matabar/matabar/issues/194)), built in
`lib/security-headers.ts`: the Content Security Policy from `proxy.ts`, because
it changes per request (also left off the build's static files under
`/_next/static/`), and the rest from `next.config.ts`:

- `Strict-Transport-Security: max-age=31536000; includeSubDomains; preload`: one
  year, on every subdomain, and eligible for the browsers' HSTS preload list
  ([#201](https://github.com/matabar/matabar/issues/201)); see "HSTS preload"
  below.
- `Content-Security-Policy`, enforced
  ([#200](https://github.com/matabar/matabar/issues/200)). Besides `'self'` it
  allows only what the Firebase sign-in on `/login` needs: scripts from
  `https://apis.google.com`, calls to the Identity Toolkit and Secure Token
  APIs, frames from `'self'` (the helper iframe at `/__/auth/iframe`), and App
  Check with reCAPTCHA (see "App Check and reCAPTCHA" below).
  `frame-ancestors 'none'` (with `X-Frame-Options: DENY`) means no page may be
  framed; the policy also sets `object-src 'none'`, `base-uri 'self'` and
  `form-action 'self'`. Violations go to `/api/csp-report`, named by
  `report-uri` and by `report-to csp` with
  `Reporting-Endpoints: csp="/api/csp-report"`.
- `Referrer-Policy: strict-origin-when-cross-origin`,
  `X-Content-Type-Options: nosniff` and a `Permissions-Policy` that turns off
  camera, microphone, geolocation, payment, USB and Topics.

**Scripts and the nonce.** Issue #200 asked whether to use nonces or keep
`'unsafe-inline'` (hashes being the other way it names). The owner chose nonces
([the owner's words](https://github.com/matabar/matabar/issues/200#issuecomment-7508055185))
and waived the week of report-only logs
([the owner's words](https://github.com/matabar/matabar/issues/200#issuecomment-7507539026)):
`'unsafe-inline'` would let any injected inline script run, and hashes cannot
cover the inline scripts Next.js writes with each render's data. The cost is
that every page renders per request (below), which only changed `/docs`.
`script-src` has no `'unsafe-inline'` and no `'unsafe-eval'` (`next dev` adds
`'unsafe-eval'` for React Refresh). `proxy.ts` makes a fresh nonce of 128 random
bits for every request, puts `'nonce-<value>'` and `'strict-dynamic'` in the
policy, and passes the policy and an `x-nonce` header on to the rendering
(replacing any the visitor sent). Next.js reads the nonce from that policy and
puts it on every script it writes; the root layout reads `x-nonce` and gives it
to `next-themes`, whose inline script sets the `dark` class before the first
paint. `'strict-dynamic'` lets a script that carries the nonce load others
(Next.js's chunks, Google's library that the Firebase SDK adds), so current
browsers ignore `'self'` and `https://apis.google.com`, which stay for older
ones. Any other inline script, such as an injected one, is blocked and reported.
Styles keep `'unsafe-inline'`: React and Radix set `style` attributes, which a
nonce cannot cover, and an injected style cannot run code.

A nonce only works in a page rendered for the request, so every page is: the
root layout reads the request headers, which makes Next.js render each page per
request (`ƒ` in the `next build` route list). They all were already except the
`/docs` pages, which were prerendered before #200. The proxy skips only
`/_next/static/` (files that run no policy of their own) and `/__/auth/`.

`/__/auth/*` is Firebase's own page, proxied from `firebaseapp.com`: `/login`
frames it and it loads Google scripts the site policy does not list, so it keeps
Firebase's headers. HSTS still covers the whole host through every other page
and route response. The profile photo (`GET /api/account/photo`) gets its own
policy, `default-src 'none'; frame-ancestors 'none'`, from the same proxy.

**HSTS preload.** The owner chose the preload list
([#201](https://github.com/matabar/matabar/issues/201)): it is the only setting
that protects a browser's very first visit, before it has seen the header. The
cost is commitment: `matabar.online` and every name under it must serve HTTPS,
and only HTTPS, for as long as the domain is on the list, because removal takes
months to reach browsers. So:

- Every subdomain added to the `dns/matabar-online` zone must serve HTTPS before
  its record is published ([DNS](../infrastructure/dns.md)). A name that cannot
  (a plain HTTP service, a mail host's web page) does not get a record under
  `matabar.online`.
- The header keeps `max-age` at one year or more, `includeSubDomains` and
  `preload`. Dropping `preload` is only the first step of leaving the list,
  through the removal form on [hstspreload.org](https://hstspreload.org/).
- Plain HTTP on port 80 is answered by Google's front end for the Cloud Run
  domain mappings, which redirects to `https://` on the same host before the
  request reaches the app; hstspreload.org requires that redirect, and checks
  the header on `https://matabar.online/`, which answers 200. The redirects the
  app serves itself from `next.config.ts` (`www` to the apex, `/register`) do
  not carry the header: Next.js answers a config redirect before it applies
  `headers()`. The domain's preload entry and `includeSubDomains` from the apex
  still cover both.
- Being on the list takes one submission of `matabar.online` on
  [hstspreload.org](https://hstspreload.org/), a web form with no API or
  provider resource, made by the owner
  ([Outside code](../infrastructure/outside-code.md)).

**Reports.** `POST /api/csp-report` (`lib/csp-report.ts`) accepts both the
`report-uri` and the Reporting API formats, reads at most 16 KB and ten reports
per request, and logs one JSON line per violation with the directive, the
blocked origin (or a keyword such as `inline`), the page path and the
disposition (`enforce` now), never a query string, a full URL or a script
sample. It always answers 204. Find them in Cloud Logging with
`jsonPayload.message="csp-violation"` or a text search for `csp-violation`.

**App Check and reCAPTCHA.** The site policy also allows what App Check with
reCAPTCHA Enterprise needs on the sign-in page. For reCAPTCHA, the paths
Google's reCAPTCHA FAQ names: scripts from `https://www.google.com/recaptcha/`
and `https://www.gstatic.com/recaptcha/`, frames from
`https://www.google.com/recaptcha/` and
`https://recaptcha.google.com/recaptcha/`, and calls to
`https://www.google.com/recaptcha/` (under `'strict-dynamic'` current browsers
need only the frames and calls; the script paths stay for older ones). For App
Check, calls to its token exchange at
`https://content-firebaseappcheck.googleapis.com`, the only host the App Check
SDK calls. They are in every page's policy, not only `/login`'s: the links into
`/login` (the header's "Sign in", the status pages) are client-side navigations,
after which the document keeps the policy of the page it was first loaded as.
For the same reason App Check keeps running in a tab that leaves `/login` by a
client-side link without signing in, until a reload; the privacy page says so.

**Adding sources.** A page or section that needs more adds them in
`lib/security-headers.ts`: to `siteDirectives` for every page, or through
`pagePolicy`'s `extra` in `policyFor` for some paths only; the extra sources are
appended per directive. A script that a trusted script loads needs no
`script-src` entry (`'strict-dynamic'`), but its frames (`frame-src`) and
requests (`connect-src`) do.

**Rolling back.** If the enforced policy breaks the site, revert the pull
request that enforced it ([#406](https://github.com/matabar/matabar/pull/406)'s
squash commit on `main`, with `git revert`) in a new pull request; Deploy ships
it like any other change, and the site is back on the report-only policy, with
only `frame-ancestors 'none'`, `object-src 'none'` and `base-uri 'self'`
enforced (and `X-Frame-Options: DENY`). For a single missing source, add it
instead (above).

**security.txt.** `/.well-known/security.txt` (`lib/security-txt.ts`, RFC 9116)
names GitHub's private vulnerability reporting for this repository as the
contact, since the site names no mailbox (see `/privacy`); the setting itself is
managed in code (see
[GitHub repositories](../infrastructure/github-repositories.md)). It is
prerendered at build time with `Expires` 180 days ahead, so every deploy moves
the date forward.

## Components and theme

The shadcn/ui components sit in `components/ui/` (`Button`, `Alert`, `Card` and
the form components, never hand-edited) and are imported as
`@/components/ui/<name>`; they take the `cn` helper from shadcn's `cn` package,
as the CLI writes them. A `components.json` lets the shadcn CLI add components:
run `bun --bun run shadcn add <component>` from `apps/home`, which runs the
`shadcn` package the lockfile pins (the theme imports `shadcn/tailwind.css`);
review what it generates before committing it. The CLI's imports use the `@/`
alias this app already has. Everything is one project, so the `lint`,
`typecheck` and `test` targets of `home` check these files too; Prettier skips
`components/ui/` and `app/theme.css` (`.prettierignore`), so they stay byte for
byte as the CLI writes them.

### The stock shadcn rule

Everything the site renders outside `/docs` is built from stock shadcn/ui
components, with no custom styling (the owner's decision in
[#337](https://github.com/matabar/matabar/issues/337)):

- Outside `components/ui/` and `app/docs/`, a `className` holds only layout
  (flex and grid with their direction, wrap and alignment, gap, padding, margin
  and `space-*`, width, `max-w-*`, `mx-auto`, `min-h-svh`, `flex-1`, `aspect-*`,
  their breakpoint prefixes, `sr-only`, `hidden`/`block` per colour scheme for
  the theme icon, and the `focus:` utilities of the skip link), or one whole
  class string of the shadcn
  [Typography](https://ui.shadcn.com/docs/components/typography) examples,
  verbatim, through `app/_components/typography.tsx` (`H1`, `H2`, `P`, `Lead`,
  `Muted`, `List`, `InlineCode`). No colours, fonts, borders, arbitrary values,
  computed class names, inline `style` (except `app/opengraph-image.tsx`, an
  image) or CSS of its own: the look comes from component props and variants.
- `app/globals.css` only imports the theme and Fumadocs' styles.
- `components/ui/` and `app/theme.css` are the CLI's output and never
  hand-edited.

`tests/ui/stock-shadcn.test.ts`, part of `home:test` and so of `ci`, enforces
it: it reads every `.ts` and `.tsx` file under `app/`, `components/` and `lib/`
and fails on a class outside the rule, a computed `className`, an inline `style`
or `<style>` element, a stylesheet file other than `app/globals.css` and
`app/theme.css`, and any stylesheet import except `./globals.css` in the two
root layouts (`app/layout.tsx`, `app/global-error.tsx`); it also compares each
file in `components/ui/` and `app/theme.css` with the SHA-256 recorded in
`tests/ui/shadcn-files.json`. To add or update a component, run
`bun --bun run shadcn add <name>` in `apps/home` and then
`bun --bun nx run home:shadcn-refresh`, which re-adds every component with
`--overwrite` and records the hashes again; commit both. The registry
(`ui.shadcn.com`) is not reachable from Claude Code cloud sessions, so the
refresh runs on a machine that reaches it. The CLI writes `cn` imports from
shadcn's `cn` package, so the app has no `lib/utils.ts`; `aliases.utils` in
`components.json` still names `@/lib/utils` because the CLI requires the field.
If a later component imports `@/lib/utils`, `typecheck` fails, and that pull
request adds the file back.

### No terminal personality

The owner asked for no personality or style on the site, so no terminal or
hacker styling comes back (#390). `tests/ui/terminal-copy.test.ts`, part of
`home:test` and so of `ci`, reads the text of every `.ts` and `.tsx` file under
`app/` (`app/docs/` and `app/opengraph-image.tsx` included), `components/`
(except the CLI's `components/ui/`) and `lib/site.ts`: string literals, the
literal parts of template strings and JSX text. It fails on a leading `$` or `>`
prompt glyph before text, `>_`, a trailing `_` cursor after text, `~/`, "command
not found", the words `sudo` and `exit`, `monospace` and a `font-mono` class
outside the one shadcn Typography `InlineCode` string. It also fails when
`app/icon.svg` holds a `<text>` element or `monospace`, so the icon is drawn
with paths. The rule has tests of its own with accepted and refused samples, so
it stays precise; a legitimate string that trips it is a sign to reword the
copy, not to loosen the rule.

### Theme

`app/theme.css` is what the shadcn CLI writes for this `components.json`
(`radix-nova`, base colour `neutral`): the stock `:root` and `.dark` tokens, the
stock `@theme inline` block and the stock base layer. The dark set applies when
an ancestor carries the `dark` class (the root layout sets it on `<html>` from
the system preference), and so do Tailwind's `dark:` variants. The site adds no
colours, font stacks, heading font or global focus rule of its own; the `Button`
is the CLI's output and is never hand-edited. `tests/ui/contrast.test.ts`
computes WCAG 2.2 AA ratios from the theme file for the pairs the site still
draws. The stock tokens fail some pairs that were removed from it as the owner's
accepted trade-off of the stock-shadcn rebuild
([#337](https://github.com/matabar/matabar/issues/337)): the input boundary, the
focus ring, the light destructive button, muted text on muted, and the dark
sidebar link.

## Docs

The repository's [`docs/`](../index.md) folder is served at
`matabar.online/docs` with [Fumadocs](https://fumadocs.dev) (`fumadocs-ui`,
`fumadocs-core` and `fumadocs-mdx`, pinned to exact versions because UI and Core
must match). The Markdown stays in `docs/` as the one source, so each page reads
the same on GitHub and on the site; how the docs share the site's theme is
[Docs theme and navigation](docs-theme.md).

- `lib/docs-source.ts` declares `../../docs` as one Fumadocs collection with the
  macro API of `fumadocs-mdx` (`defineDocs` from `fumadocs-mdx/macro`, expanded
  by the bundler), not async, so every page compiles in full, and without
  processed Markdown, whose export would import `fumadocs-core` from `docs/`,
  where it does not resolve. The files have no frontmatter: the page title is
  the first `#` heading.
- `lib/docs-markdown.ts`, a remark plugin that `source.config.ts` adds, sets
  that heading as the frontmatter `title`, removes it from the body (Fumadocs
  renders the title) and rewrites relative links: a link to another page under
  `docs/` becomes its `/docs` URL (`index.md` is its folder's page), and a link
  to any other repository file goes to its page on GitHub (`main`). Write links
  relative to the file, as GitHub reads them.
- `lib/docs-source.ts` also builds the page tree; the sidebar follows the
  folders. `docs/meta.json` sets the order of the top level; folders without one
  are sorted by title.
- `app/docs/layout.tsx` uses Fumadocs' `DocsLayout` and
  `app/docs/[[...slug]]/page.tsx` renders a page. The pages are the files under
  `docs/` at build time (`generateStaticParams`, `dynamicParams = false`); any
  other `/docs` path is a 404. Like every page they render per request, for the
  CSP nonce (see [Security headers](#security-headers)). Fumadocs' theme
  provider is off, since the root layout provides the theme; its theme switch is
  on and changes that same shared theme, as the switch in the site header does.
  Search is on: the default dialog asks `app/api/search/route.ts`, which builds
  a full-text index from the page source (`createFromSource`) and answers
  `GET /api/search?query=`.
- `app/globals.css` imports Fumadocs' `shadcn.css` and `preset.css`, so the docs
  take the site's shadcn tokens.
- `fumadocs-mdx` generates no index: the collection exists only in the bundle,
  so `typecheck` needs no generation step. Under Bun, `next dev` and
  `next build` write temporary evaluation bundles to `.source/` and delete each
  one when done; the folder stays ignored by Git, Prettier, ESLint and Docker,
  so a bundle left by a killed build is never checked or committed.
- The `lint`, `typecheck`, `test`, `build` and `image` targets take `docs/**` as
  an input, so a docs change affects `home`, runs the `image` check (which
  requests a `/docs` page and `/api/search`) and redeploys the site. The
  `Dockerfile` copies `docs/` into the build stage.

## Develop

From the repository root, after
`bun install --frozen-lockfile --ignore-scripts`:

```bash
bun --bun nx run home:build        # production build
cd apps/home && bun --bun run next dev
```

Always run Next.js with `bun --bun` (or through Nx): without `--bun` the
`#!/usr/bin/env node` shebang would look for a real Node.

## JavaScript budget

The landing, privacy and terms pages are server components. The only client code
on them is the theme provider, the theme menu of the shared header (the shadcn
`DropdownMenu`, which brings Radix's menu and its popper) and the shadcn
`Avatar` (the sign-in control is a plain link). They ship React and the Next.js
client, about 137 kB gzipped in 7 chunks before the menu, and 183 kB in 10
chunks with it (measured December 2026). `scripts/check-js-budget.ts` runs after
`next build` in the `build` target and fails if any of the three pages exceeds
190 kB gzipped, so a new client component or dependency on them is noticed. It
adds the route's `rootMainFiles` and `entryJSFiles` from the build output; the
legacy polyfill chunk is not counted because browsers that run modules never
fetch it. Change the budget in the script when a bigger page is intended.

## Checks

Nx targets (`apps/home/project.json`), run in the `checks` job (`image` in its
own job) with read-only permissions and no cloud credentials. See the
[Nx and checks guide](../development/nx-and-checks.md) for affected detection
and the aggregate `ci` check.

| Target           | Job                      | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fmt`            | `checks`                 | Prettier `--check` (Google TypeScript and CSS style, settings in the root `.prettierrc.json`); `fmt-fix` formats in place                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `lint`           | `checks`                 | ESLint with the shared root config and the Next.js rules                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `typecheck`      | `checks`                 | `next typegen`, then `tsc --noEmit`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `test`           | `checks`                 | `bun test`: the pages render, every internal link points to an existing route, the privacy page names no contact address; robots and the sitemap list the right paths, and the icon and preview files exist; the security headers, the CSP report endpoint and `security.txt`; the docs title and link rewriting; the landing page signed in and out; the sign-in steps (popup, the "Continue in this tab" redirect fallback and its return, no navigation on a refused session); App Check on the sign-in page (started once, before Auth, its token on the Identity Platform requests; a failed token or an App Check that cannot start not stopping sign-in) and the App Check and reCAPTCHA sources in the policy; the data layer's in-memory twin (copies, `create` on an existing document, reads before writes, all-or-nothing and retried transactions) and the Firestore adapter (value conversion, error mapping); the ordered deletion steps (order, a failed step and its retry, a timed-out deletion that went through, nothing personal logged, the name and photo erased before the sign-in record, a photo next to an existing marker deleted on resume, the marker left to expire so a late welcome step cannot recreate the profile, a failed Identity Platform step finished by the next request two days later without recreating a profile, a deleted account's cookie refused on every POST); the photo pipeline (256 x 256 WebP, GPS EXIF gone, EXIF orientation, quarter turns, crops, the first frame of an animated WebP, a 30-megapixel input and other formats refused); uploads (JPEG, PNG and WebP stored with the source `upload` and counted, the type from the bytes, HEIC, a renamed non-image, a damaged JPEG, no file, a file over 10 MiB, a declared length over the limit refused before reading, a chunked body cut off at the limit, the daily limit checked before reading, a third upload in flight refused and the places given back, a body that trickles in cut off at the deadline, a browser that stops sending answered without a 502, a deletion started during the upload winning, a sign-in never replacing an upload, the upload form and its messages, the terms); cropping and turning (the framing fields all or none, forged and out-of-range values, a field sent twice or as a file, a non-quarter turn refused; each turn after an EXIF orientation 6, other measured dimensions giving the centre square, the 64 px floor, clamping; a framed upload stored end to end and refused ones storing nothing; the cropper's view arithmetic (turns, zoom limits, panning) and what it posts kept by the server; the upload form without framing fields and the cropper's controls; `img-src` without `blob:`); the Google photo (the provider entry's address over the top-level one, another host refused without a request, redirects, over 1 MB and the 2-second deadline, a slow fetch or lookup not holding sign-in, an upload or removal never replaced by a sign-in, the daily limit and removal at it, a photo fetched during a deletion not stored, the photo served only to its owner with `nosniff`, `default-src 'none'` and private caching, the header's photo and initials); the display name rules (NFC, Hebrew with niqqud, a family emoji, each removed character, the joiners kept), the welcome step (a double submit, refused names) and name changes; the header (the name, "Account", a deleted account's cookie, sign-out elsewhere signing it out); `/login` showing the sign-in to a revoked cookie the header still accepts; the name field's error (`role="alert"`, `aria-describedby`, `autofocus`); the session, logout and account deletion logic (origin checks, the cache cleared on logout, sign-in age, cookie attributes (host-only, the old cookie expired), `/api/me` gone, revocation and the revocation check, no open redirect, nothing secret logged) and the Identity Platform client |
| `build`          | `checks`                 | `next build` (standalone output), then the JavaScript budget                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `image`          | `image`                  | fails if the `oven/bun` tag in `Dockerfile` differs from the dev shell's Bun; then builds the container, starts it, requests `/` (and checks its security headers, that its enforced CSP has a different nonce on each request, no `'unsafe-inline'` in `script-src` and the nonce on the page's scripts, that the profile photo keeps `default-src 'none'`, that `/__/auth/` does not get the headers, `security.txt`, a `/docs` page and `/api/search`), runs `lib/photos` with the image's `sharp` (`scripts/photo-smoke.ts`), and fails if the image holds a `node` that is not the symlink to Bun (needs Docker)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `links-external` | `checks` (advisory step) | lychee over `docs/**/*.md` and the sources under `app/` and `components/`, no build; never fails the job                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

`next build` does not type-check (`typescript.ignoreBuildErrors` in
`next.config.ts`) and `build` does not depend on `typecheck`: the `typecheck`
target, which `ci` requires through the `checks` job, is the one place `tsc`
runs, so the `build` target, the `image` build and the home deploy skip it. A
bare `nx run home:build` therefore does not type-check; run `typecheck` (or
`bun run check`) for that. Both targets set `parallelism: false` because
`next typegen` and `next build` both write `.next/types`, so one Nx run never
executes them at the same time.

These replace the old `html` and `links` targets: the HTML is now generated, so
html-validate has nothing hand-written to check, and internal links are covered
by `test`. Lychee and bun come from the dev shell (`flake.lock`; `nix develop`).
The `oven/bun` tag in `Dockerfile` follows the dev shell's Bun, and Dependabot
does not bump it (`.github/dependabot.yml` ignores it). When a `flake.lock` bump
moves Bun, `scripts/check-bun-tag.sh`, the first step of the `image` target,
fails until the tag in both `FROM` lines is set to `bun --version` (it also
fails on any `FROM` line or `oven/bun` mention not written exactly as
`FROM oven/bun:<version>-slim [AS <name>]`); check that the
`oven/bun:<version>-slim` tag exists on Docker Hub.

Why no Node, and what was proven: Next.js 16 builds and serves in production
mode on Bun 1.4 in this image. The only `node` in the image is the symlink to
`bun` that the official Bun image ships for scripts with a node shebang. The
`image` job keeps proving it.

## Deploy

`.github/workflows/deploy-home.yml` builds the image from the Dockerfile, pushes
it to Artifact Registry tagged with the commit SHA, and deploys it as a new
Cloud Run revision of the service `home` in `europe-west4`. It runs in two ways:

- **On a push to `main`, inside Deploy.** One workflow runs on a push to `main`:
  Deploy (`.github/workflows/deploy.yml`, see
  [Plan, deploy and drift](../infrastructure/plan-deploy-drift.md)). Its `home`
  job calls `deploy-home.yml` as a reusable workflow after the infrastructure
  plan, report and apply, so a new revision never serves before the
  infrastructure it needs exists. The job runs only when the site changed since
  the last successful Deploy: the app (not its README), `docs/` (served at
  `/docs`), the root `package.json`, `bun.lock`, `tsconfig.common.json`,
  `.dockerignore` or the two deploy workflow files
  (`.github/scripts/deploy-changes.sh`, in Deploy's `base` job, which holds no
  credentials). It also needs either no change under `infra/` since that run
  (the plan, apply and report are then skipped and it starts right after
  `base`), or a plan that succeeded and was not blocked by a destroy or replace
  (the `report` job) and an apply that succeeded or had nothing to apply. A
  manual Deploy run has no base and deploys the app. A failed `home` job fails
  the Deploy run, so the next push diffs from the last successful run and
  deploys the app again.
- **By hand, at once.** A dispatch of **Deploy home** from the Actions tab runs
  without a plan or apply: with `image_tag` it is the rollback (see
  [Roll back](#roll-back)), without it it builds and deploys the head of `main`
  (use it to redeploy; run it from `main`, a dispatch from another branch is
  skipped).

The job uses only published, SHA-pinned actions (`google-github-actions/auth`,
`docker/login-action`, `docker/setup-buildx-action`, `docker/build-push-action`,
`google-github-actions/deploy-cloudrun`) with no custom code and no Nx, so the
job holds credentials but runs no repository code beyond the Docker build.

The job's `deploy-home` concurrency group runs one deployment at a time, whether
Deploy calls it or it is dispatched: a later one waits and never cancels a
running one. GitHub keeps one pending job in the group and cancels the older
pending one; a cancelled call leaves its Deploy run cancelled (not failed, but
not successful either), so the next push deploys again. The group is the job's,
not the workflow's, so a call does not nest inside Deploy's own
`production-apply` group, which already runs one Deploy run (plan, apply and
`home`) at a time.

- **No long-lived keys.** The job authenticates with Workload Identity
  Federation as the service account `github-deploy-home` (repository variables
  `WIF_DEPLOY_PROVIDER` and `WIF_DEPLOY_SERVICE_ACCOUNT`). Google trusts only
  tokens from `refs/heads/main` whose workflow is exactly
  `.github/workflows/deploy-home.yml`; renaming the file means applying
  `infra/modules/gcp/github-wif` again. When Deploy calls it, the token's
  `job_workflow_ref` still names `deploy-home.yml` (GitHub names the called
  workflow), so the same trust covers both routes. Only this file's job
  authenticates as the deploy identity: a job written in `deploy.yml` would
  carry `deploy.yml` and be refused. The service account can push to one
  repository and deploy one service, nothing else.
- **No approval gate.** A deploy does not use the `production` environment: a
  merge to `main` is the approval. (Infrastructure applies need no approval
  either, but stop on a plan that destroys or replaces anything.)
- **Who owns the image.** OpenTofu creates the service with a placeholder image
  and ignores later image changes; this workflow sets the image (see
  [infrastructure docs](../infrastructure/cloud-run-service.md)). To go back to
  an earlier image, see "Roll back" below.
- **Who may call it.** Only Deploy (`deploy.yml`, on a push to `main` or a
  manual run) calls `deploy-home.yml`. A called job's token still names
  `deploy-home.yml` on `main`, so a caller on `pull_request_target` or
  `workflow_run` (both run with the `main` ref) would pass the trust: neither
  this workflow nor any caller of it ever uses those triggers. It runs only in
  this repository on `main`.

**Ordering an app change that needs infrastructure.** Deploy applies before it
deploys, but the old revision keeps serving during the apply, and a blocked or
failed apply holds the app back. So app code that needs new infrastructure (a
bucket, secret, IAM binding or API) is written to work with the old
infrastructure too: add the resource first, use it after. Prefer a separate
infrastructure pull request merged first, then the app pull request; removing
infrastructure goes the other way (the app stops using it first).

## Roll back

One action, no rebuild: dispatch **Deploy home** from `main` with the input
`image_tag` set to the full (lowercase, 40-character) commit SHA of an earlier
deploy. Every deploy pushes its image tagged with its commit, so that SHA names
an image that is already in Artifact Registry. From the Actions tab ("Run
workflow", branch `main`, fill in `image_tag`), or:

```bash
gh workflow run deploy-home.yml --ref main -f image_tag=<earlier-sha>
```

The run skips the checkout and the Docker build and deploys
`…/home/home:<earlier-sha>` as a new revision of `home`, which takes all traffic
as on every deploy. The service is labelled `commit-sha=<earlier-sha>`. Rolling
forward is the same action with a newer SHA; an empty `image_tag` builds and
deploys the head of `main`.

- **Same workflow, same identity.** It is a `workflow_dispatch` input of
  `deploy-home.yml`, so it runs as `github-deploy-home` under the existing
  Workload Identity trust (`main`, this file). No new workflow, no new
  permission and no bootstrap apply. The rollback runs no repository code: only
  `google-github-actions/auth` and `deploy-cloudrun`.
- **Which images exist.** Artifact Registry keeps the 10 most recent images
  regardless of age and deletes older ones after 30 days
  (`docs/infrastructure/cloud-run-service.md`). A tag that no longer exists
  makes the deploy step fail, and nothing changes. List the tags, newest first
  (read-only):

  ```bash
  gcloud artifacts docker images list europe-west4-docker.pkg.dev/matabar-online-prod/home/home --project=matabar-online-prod --include-tags --sort-by=~UPDATE_TIME --limit=10 --format='table(tags,updateTime)'
  ```

- **What it rolls back.** The image only: the app code and its dependencies. The
  service configuration (scaling, CPU, memory, runtime account, IAM) is
  OpenTofu's and stays as it is; roll that back with a pull request in `infra/`.
- **What a rollback does to OpenTofu.** Nothing: the plan of `cloud-run/home`
  stays clean and no apply undoes it. OpenTofu ignores the image, the revision
  name and the revision labels and annotations; service labels are
  non-authoritative in the Google provider (only `environment` and `managed_by`
  are managed, so the action's `managed-by` and `commit-sha` labels are not
  drift); and the rollback does not change traffic, which stays "latest
  revision, 100 %" as OpenTofu created it. The daily drift plan therefore
  reports nothing.
- **One run at a time.** The job's `deploy-home` concurrency group, shared with
  Deploy's `home` job, keeps one running and one pending deployment; a newer
  pending one replaces the older one. A rollback does not wait for a Deploy
  run's plan or apply, only for a deployment that is already running. Dispatch a
  rollback when no deploy is running or queued, and check that its run is the
  one that finished.
- **It holds until the next deploy.** The next Deploy run whose `home` job runs
  (a push to `main` that changes the app, see [Deploy](#deploy)) builds and
  deploys the head of `main` again. Revert the bad change on `main` in a pull
  request before that, or the rollback is undone by the next merge.
- **Why not move traffic to an old revision.** `deploy-cloudrun` can pin traffic
  (`revision_traffic`), but a pinned service gives every later deploy's revision
  no traffic until someone moves it back, so a normal deploy would silently not
  go live. Redeploying the old image keeps "latest takes all traffic" true at
  all times, at the cost of a new revision (a cold start on the first request).

### Rehearsal

Run by the owner, at least once and after any change to `deploy-home.yml`. Only
steps 2 and 4 change production; the others are read-only.

1. **Note the current and previous image.** List the tags (command above).
   <!-- markdownlint-disable-next-line MD013 --> `CURRENT` is the newest tag,
   the one the service runs; check it with
   <!-- markdownlint-disable-next-line MD013 -->
   `gcloud run services describe home --project=matabar-online-prod --region=europe-west4 --format='value(spec.template.spec.containers[0].image,metadata.labels.commit-sha,status.traffic)'`.
   `PREVIOUS` is the next tag in the list.
2. **Roll back.**
   `gh workflow run deploy-home.yml --ref main -f image_tag=PREVIOUS`, then
   `gh run watch` on that run. Expected: the run succeeds in about a minute;
   "Checkout", "Log in to Artifact Registry", "Set up Docker Buildx" and "Build
   and push the image" are skipped.
3. **Check the rollback.** The `describe` command from step 1 shows the image
   `…/home/home:PREVIOUS`, the label `commit-sha` = `PREVIOUS`, and all traffic
   on the latest revision (`latestRevision: true`, percent 100).
   `curl -sS -o /dev/null -w '%{http_code}\n' https://matabar.online/` prints
   `200`.
4. **Roll forward.**
   `gh workflow run deploy-home.yml --ref main -f image_tag=CURRENT`. Expected:
   as in step 2; the `describe` command shows `CURRENT` again, and the site
   answers `200`.
5. **Check OpenTofu sees no drift.** `gh workflow run drift.yml --ref main`.
   Expected: the run succeeds, the plan of `cloud-run/home` has no changes, and
   no drift issue is opened or updated.
6. **Record it** in the table below in a pull request (date, the two SHAs, the
   run ids).

| Date       | Rolled back to                                                                    | Rolled forward to                                                                 | Runs                                                                                                                                                                                                                                                           | Result                                                                                                                                                                                                                                                                                                                                                         |
| ---------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-03 | `4e13de3` (`4e13de34ac7c20f08e07495feea0fc83d889cce4`), revision `home-00013-vfv` | `2dc654f` (`2dc654f241e3407c118af5cfbb9f344a82754be0`), revision `home-00014-m9h` | rollback [47155319021](https://github.com/matabar/matabar/actions/runs/47155319021), roll forward [47155473006](https://github.com/matabar/matabar/actions/runs/47155473006), drift [47155620103](https://github.com/matabar/matabar/actions/runs/47155620103) | Pass. Both deploys succeeded with the checkout, registry login, Buildx and build steps skipped; each time the service showed the image and `commit-sha` label, the latest revision took 100 % of traffic, and `https://matabar.online/` answered `200`. The drift plan showed no changes on all 8 units, `cloud-run/home` included; no drift issue was opened. |
