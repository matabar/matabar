# auth

Session cookie verification for apps on `matabar.online`, imported as
`@workspace/auth`. Commit scope: `auth`.

Sign-in happens once, on `https://matabar.online/login` (served by `apps/home`).
After a Google sign-in through GCP Identity Platform, `apps/home` sets an
Identity Platform **session cookie** named `__Secure-matabar-session` with
`Domain=matabar.online; Path=/; HttpOnly; Secure; SameSite=Lax` and a lifetime
of 14 days. Browsers send it to the apex and to every subdomain. This package
checks that cookie locally: the RS256 signature against Google's published
certificates (cached for the `max-age` Google sends, at least five minutes; an
unknown key id refetches at most once a minute, so a cookie signed with a key
Google published within that minute is rejected until the refetch; a failed
fetch keeps the last good keys), the issuer
`https://session.firebase.google.com/matabar-online-prod`, the audience, the
expiry, the issue time and the sign-in time (5 seconds of clock skew allowed).
Apps make no call to `apps/home` per request. The design is in
[#64](https://github.com/matabar/matabar/issues/64); the implementation is
[#67](https://github.com/matabar/matabar/issues/67).

It is framework-neutral: everything takes a standard web `Request`, so it works
in Next.js route handlers, Bun.serve, Hono and anything else on the Fetch API.
Its only dependency is [`jose`](https://github.com/panva/jose).

## Adopt it in a new app

1. Add `"@workspace/auth": "workspace:*"` to the app's `package.json` (Bun
   workspaces link it; nothing is published). A Next.js app also lists it in
   `transpilePackages`. Copy `packages/auth` into the app's Docker build
   context, as `apps/home/Dockerfile` does.
2. Serve the app on a subdomain of `matabar.online` over HTTPS. Only those hosts
   receive the cookie, and only those addresses are accepted as `return`
   targets.
3. Read the user:

```ts
import { createAuth } from "@workspace/auth"

const auth = createAuth() // matabar.online defaults; one instance per process (it caches keys)

export async function handler(request: Request): Promise<Response> {
  const user = await auth.getUser(request) // User | null
  return Response.json({ signedIn: user !== null, name: user?.name })
}

export async function privatePage(request: Request): Promise<Response> {
  const result = await auth.requireUser(request) // User, or a 303 to /login?return=<this address>
  if (result instanceof Response) return result
  return new Response(`Hello ${result.name ?? "there"}`)
}
```

A `User` has `uid`, `email`, `emailVerified`, `name`, `picture`, `authTime`,
`issuedAt` and `expiresAt`. Missing, malformed, expired, tampered or foreign
cookies all give `null`. To sign out, send the visitor to
`https://matabar.online/logout?return=<url>` (a confirmation page; logging out
is a form POST checked for its origin). `GET https://matabar.online/api/me`
returns the same profile as JSON for pages on `matabar.online` itself.

## What it does not do

- **Revocation.** Local verification cannot see that a session was revoked (by
  logging out elsewhere or by deleting the account) until the cookie expires.
  Logging out revokes all of the user's sessions (`validSince`), but other apps
  keep accepting their cookies until they expire. Before a sensitive action,
  check revocation server-side: look the user up (Identity Platform
  `accounts:lookup`, or the Admin SDK's `verifySessionCookie(cookie, true)`) and
  reject a cookie whose `auth_time` is before the user's `validSince`.
  `apps/home` does this before deleting an account (`currentUnrevokedUser` in
  `apps/home/lib/session.ts`); its runtime account has the custom role
  `homeAuthUsers` for it.
- **Cookie tossing.** Any host under `matabar.online` can set a cookie with the
  same name for the whole domain. Browsers send the more specific one first, and
  this package reads the first. Only run trusted apps on subdomains; a subdomain
  served by someone else could plant a session it controls.
- **Creating cookies.** Only `apps/home` creates and clears them. The
  `sessionCookie` and `clearedSessionCookie` helpers here produce the
  `Set-Cookie` values, so the attributes are defined once.

## Other exports

- `safeReturnUrl(value, domain)`: accepts only `https://` addresses on the
  domain or its subdomains (or a path such as `/account`), with no credentials
  or port. Anything else gives the home page, so there is no open redirect.
- `loginUrl(returnTo, config)`: the login address with a checked `return`.
- `publicUrl(request)`: the address the visitor asked for, as `https://` plus
  the `Host` header, path and query. TLS ends before the app on Cloud Run, so
  `request.url` says `http:`. `requireUser` uses it.
- `verifySessionCookie(cookie, { projectId, keys })`, `googleSessionKeys()`,
  `readCookie`, `readSessionCookie`, the constants `SESSION_COOKIE_NAME`,
  `SESSION_MAX_AGE_SECONDS` and the `matabar` config.

## Checks

Targets (`packages/auth/project.json`), run as `bun --bun nx run auth:<target>`
and by the `fmt`, `lint`, `typecheck` and `test` jobs of the PR checks:

- `fmt`: `prettier --check` (settings in the root `.prettierrc.json`); `fmt-fix`
  formats in place.
- `lint`: ESLint with the shared root config.
- `typecheck`: `tsc --noEmit` against the shared root `tsconfig.common.json`.
- `test`: `bun test`. Tokens are signed with a key pair generated per run,
  standing in for Google's. The tests cover valid, missing, malformed, expired,
  tampered, wrongly signed, unsigned, foreign-project and ID-token (not session)
  cookies; requests to the apex and subdomains; the login redirect; the
  return-address checks; the cookie attributes; and key caching and rotation.

No Nx generator was used: the workspace has no `@nx/js` plugin (and `nx.json`
takes no plugins), so the project follows the hand-written layout of
`packages/ui`.
