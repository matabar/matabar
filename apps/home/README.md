# home

The site for `matabar.online`: a Next.js app built with shadcn/ui (`@workspace/ui`) and run by Bun in a container, with no Node anywhere. Commit scope: `home`.

`matabar.online` is served by this app as the Cloud Run service `home` (europe-west4), through domain mappings for the apex and `www`; `www` is redirected to the apex by the app ([#66](https://github.com/matabar/matabar/issues/66)). The domain mappings and DNS records are managed under [`infra/`](../../infra/README.md).

## Layout

- `app/`: the App Router routes and `globals.css` (the shadcn theme tokens set to the page's terminal colours). Routes: `/` (landing page: Register and Log in when signed out, the name and an Account link when signed in, and links to the two text pages below; rendered per request), `/login`, `/logout` and `/account`, the API routes under `app/api/` (see "Sign-in"), `/privacy` (what sign-in stores, the one session cookie, self-service deletion, no contact address by design), `/terms` (terms of use). The two text pages share `app/_components/document.tsx`; they are the privacy and terms links of the Google OAuth consent screen ([#67](https://github.com/matabar/matabar/issues/67)).
- `lib/`: server code for sign-in (`session.ts`: the session, logout, account deletion, revocation check and "who am I" logic, independent of Next.js; `identity-toolkit.ts`: the Identity Platform admin calls; `server.ts`: the per-process instances and the development user; `firebase-config.ts`: the public client configuration).
- `tests/`: `bun test` tests.
- `next.config.ts`: `output: "standalone"`, a permanent redirect from `www.matabar.online` to the apex (host match, path and query kept; `image-smoke.sh` checks it), `@workspace/ui` and `@workspace/auth` transpiled, the `/__/auth/*` proxy to Firebase (see "Sign-in"), image optimisation off (it needs `sharp`, a native module, and the page has no images).
- `Dockerfile`: two Bun stages (`oven/bun:1.4.5-slim`, the same Bun as the root `.tool-versions`); the build context is the repository root. The image listens on `PORT` (8080) and runs as the non-root `bun` user.
- `scripts/image-smoke.sh`: what the `image` target runs.

## Sign-in

Google sign-in through GCP Identity Platform ([#67](https://github.com/matabar/matabar/issues/67)). The session cookie and how other apps read it are described in [`packages/auth`](../../packages/auth/README.md); the Identity Platform unit, the API key and the owner steps in [`infra/README.md`](../../infra/README.md#sign-in-identity-platform).

| Route | What it does |
| --- | --- |
| `GET /login?return=<url>` | "Continue with Google": the Firebase JS SDK signs in in a popup (in-memory persistence, nothing kept in the browser), posts the ID token to `/api/session`, then goes to `return`. Signed-in visitors go straight to `return`. The first sign-in creates the account. |
| `POST /api/session` | JSON `{ idToken }`. Exchanges it for a 14-day session cookie (`createSessionCookie`) and sets it for `matabar.online` and its subdomains. Rejects a request whose `Origin` is not `https://matabar.online` (403), and a sign-in older than five minutes (`auth_time`, 401). |
| `GET /logout?return=<url>` | A confirmation page with a "Log out" form (a state change, so not a plain link). |
| `POST /api/logout` | Form field `return`. Checks `Origin`, revokes the user's sessions (`accounts:update` with `validSince` now), clears the cookie, and redirects to `return`. |
| `GET /account` | Name and email from the session cookie, a link to log out, and **Delete account** (a form with a required confirmation box). Signed-out visitors go to `/login?return=…/account`. |
| `POST /api/account/delete` | Form field `confirm=delete`. Checks `Origin`, then checks the session is not revoked (`accounts:lookup`: the user exists, is not disabled, and `auth_time` is not before `validSince`), deletes the user (`accounts:delete`), clears the cookie and goes to `/?deleted=1`. A revoked session only loses its cookie and goes to `/login`. |
| `GET /api/me` | "Who am I": `{ "user": { uid, name, email, picture } }` or `{ "user": null }`, never cached. Apps on subdomains verify the cookie themselves with `@workspace/auth` instead. |

Every `return` goes through `safeReturnUrl`: only `https://` addresses on `matabar.online` or a subdomain, anything else gives the home page.

- **Browser method.** `authDomain` is `matabar.online`, and `next.config.ts` proxies `/__/auth/*` to `matabar-online-prod.firebaseapp.com`, as in option 3 of Firebase's [redirect best practices](https://firebase.google.com/docs/auth/web/redirect-best-practices). The popup and its storage are first-party, so sign-in works with third-party storage blocked, and Google shows `matabar.online`. The OAuth client's redirect URI is `https://matabar.online/__/auth/handler`. `/__/firebase/init.json` is deliberately not proxied: the helper fetches it, and with Next's 404 it always uses the key the page passes (`home-web`), never a project default key. The proxy forwards the browser's request headers, cookies included, to `firebaseapp.com` (Google); a signed-in visitor never reaches `/login`, so the session cookie is rarely among them.
- **Public configuration.** `lib/firebase-config.ts` holds the API key `home-web`. It is public by design: restricted to the Identity Toolkit and Secure Token APIs and to `https://matabar.online/*`.
- **No key, no secret at runtime.** The server calls the Identity Platform admin API with an access token from the Cloud Run metadata server, as the runtime service account. Its custom role `homeAuthUsers` allows creating sessions and reading, updating (revoking) and deleting users, nothing else.
- **Logs.** Failures log the operation and HTTP status only: never a token, a cookie or an email address. Cloud Run's request log keeps every URL, so it records Google's redirect to `/__/auth/handler`, including its one-time authorization code (used at once and useless afterwards).
- **Sign-in only on `matabar.online`.** Identity Platform's only authorized domain and the API key's only referrer are `https://matabar.online`, so sign-in cannot work from a local server or a preview.

### Local development without real credentials

```bash
cd apps/home && HOME_DEV_USER="Ada" bun --bun run next dev
```

`HOME_DEV_USER` signs every request in as a fake user with that name (only under `next dev`; a production build ignores it), so signed-in pages can be built without Google. With it, the admin calls (revoke, lookup, delete) are no-ops, so logging out and deleting the account can be clicked through locally. `/api/logout` accepts posts from `http://localhost:$PORT` (3000 by default) in development. Without `HOME_DEV_USER` you are signed out; "Continue with Google" fails locally by design.

## Develop

From the repository root, after `bun install --frozen-lockfile --ignore-scripts`:

```bash
bun --bun nx run home:build        # production build
cd apps/home && bun --bun run next dev
```

Always run Next.js with `bun --bun` (or through Nx): without `--bun` the `#!/usr/bin/env node` shebang would look for a real Node.

## Checks

Nx targets (`apps/home/project.json`), run in jobs with read-only permissions and no cloud credentials. See the root [README](../../README.md#nx-and-pull-request-checks) for affected detection and the aggregate `ci` check.

| Target | Job | What it does |
| --- | --- | --- |
| `lint` | `lint` | ESLint with the shared root config and the Next.js rules |
| `typecheck` | `typecheck` | `next typegen`, then `tsc --noEmit` |
| `test` | `test` | `bun test`: the pages render, every internal link points to an existing route, the privacy page names no contact address; the landing page signed in and out; the session, logout, account deletion and "who am I" logic (origin checks, sign-in age, cookie attributes, revocation and the revocation check, no open redirect, nothing secret logged) and the Identity Platform client |
| `build` | `build` | `next build` (standalone output) |
| `image` | `image` | builds the container, starts it, requests `/`, and fails if the image holds a `node` that is not the symlink to Bun (needs Docker) |
| `links-external` | `links` (advisory) | lychee over the prerendered HTML; never fails the job |

These replace the old `html` and `links` targets: the HTML is now generated, so html-validate has nothing hand-written to check, and internal links are covered by `test`. Lychee is pinned in `apps/home/.tool-versions` (install with `mise run install`); bun is the root pin. The base image tag in `Dockerfile` is bumped by Dependabot (`docker` ecosystem); bump `.tool-versions` with it.

Why no Node, and what was proven: Next.js 16 builds and serves in production mode on Bun 1.4 in this image. The only `node` in the image is the symlink to `bun` that the official Bun image ships for scripts with a node shebang. The `image` job keeps proving it.

## Deploy

`.github/workflows/deploy-home.yml` deploys on every push to `main` that changes the app, `packages/ui`, `packages/auth`, the root `package.json`, `bun.lock` or `tsconfig.common.json` (not this README), and on manual dispatch from the Actions tab (use it for the first deploy and to redeploy; run it from `main`, a dispatch from another branch is skipped). It builds the image from the Dockerfile, pushes it to Artifact Registry tagged with the commit SHA, and deploys it as a new Cloud Run revision of the service `home` in `europe-west4`. All of it uses published, SHA-pinned actions (`google-github-actions/auth`, `docker/login-action`, `docker/setup-buildx-action`, `docker/build-push-action`, `google-github-actions/deploy-cloudrun`) with no custom code and no Nx, so the job holds credentials but runs no repository code beyond the Docker build.

- **No long-lived keys.** The job authenticates with Workload Identity Federation as the service account `github-deploy-home` (repository variables `WIF_DEPLOY_PROVIDER` and `WIF_DEPLOY_SERVICE_ACCOUNT`). Google trusts only tokens from `refs/heads/main` whose workflow is exactly `.github/workflows/deploy-home.yml`; renaming the file means applying `infra/modules/gcp/github-wif` again. The service account can push to one repository and deploy one service, nothing else.
- **No approval gate.** Unlike infrastructure applies, a deploy does not wait for the `production` environment: a merge to `main` is the approval.
- **Who owns the image.** OpenTofu creates the service with a placeholder image and ignores later image changes; this workflow sets the image (see [`infra/README.md`](../../infra/README.md#cloud-run-service-home)). To roll back, re-run the workflow on an older commit from the Actions tab, or deploy an older image tag with `gcloud run deploy`.
- The workflow never uses `pull_request_target`, and it runs only in this repository on `main`.
