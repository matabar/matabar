// The login, logout and "who am I" logic, independent of Next.js so the tests
// can call it with plain Requests. app/api/*/route.ts wire it up.
import {
  clearedSessionCookie,
  safeReturnUrl,
  SESSION_MAX_AGE_SECONDS,
  sessionCookie,
  verifySessionCookie,
  type Auth,
  type KeyResolver,
  type User,
} from '@workspace/auth';

import {IdentityToolkitError, type IdentityToolkit} from './identity-toolkit';

/** A session is created only from a sign-in at most this old. */
export const SIGN_IN_MAX_AGE_SECONDS = 5 * 60;
/** ID tokens are around 1 KB; anything far larger is not one. */
const MAX_ID_TOKEN_LENGTH = 8192;

export interface SessionDeps {
  /** `https://matabar.online`: the only origin allowed to post. */
  origin: string;
  domain: string;
  projectId: string;
  auth: Auth;
  keys: KeyResolver;
  toolkit: IdentityToolkit;
  now?: () => Date;
  log?: (message: string) => void;
}

const noStore = {'cache-control': 'no-store'};

const text = (status: number, message: string, headers: HeadersInit = {}) =>
  new Response(message, {
    status,
    headers: {
      ...noStore,
      'content-type': 'text/plain; charset=utf-8',
      ...headers,
    },
  });

/**
 * True when the request comes from a page on `origin`. Browsers send `Origin`
 * on every POST; a missing header is treated as cross-site.
 */
export function isSameOrigin(request: Request, origin: string): boolean {
  return request.headers.get('origin') === origin;
}

/** POST /api/session with `{ idToken }`: sets the session cookie. */
export async function createSession(
  request: Request,
  deps: SessionDeps,
): Promise<Response> {
  const log = deps.log ?? console.warn;
  if (!isSameOrigin(request, deps.origin))
    return text(403, 'cross-site request');
  if (!request.headers.get('content-type')?.startsWith('application/json'))
    return text(415, 'expected JSON');

  let idToken: unknown;
  try {
    idToken = ((await request.json()) as {idToken?: unknown}).idToken;
  } catch {
    return text(400, 'invalid JSON');
  }
  if (
    typeof idToken !== 'string' ||
    idToken.length === 0 ||
    idToken.length > MAX_ID_TOKEN_LENGTH
  ) {
    return text(400, 'missing idToken');
  }

  let cookie: string;
  try {
    cookie = await deps.toolkit.createSessionCookie(
      idToken,
      SESSION_MAX_AGE_SECONDS,
    );
  } catch (error) {
    log(
      `session: ${error instanceof IdentityToolkitError ? error.message : 'unexpected error'}`,
    );
    // Google answers 400 for an invalid or expired ID token (and for some
    // misconfigurations, hence the log line above).
    if (error instanceof IdentityToolkitError && error.status === 400)
      return text(401, 'sign-in not accepted');
    return text(502, 'sign-in service unavailable');
  }

  // Check what Google issued, and that the sign-in itself is recent, so an old
  // ID token taken from a browser cannot be turned into a 14-day session.
  const user = await verifySessionCookie(cookie, {
    projectId: deps.projectId,
    keys: deps.keys,
    currentDate: deps.now,
  });
  const nowSeconds = Math.floor((deps.now?.() ?? new Date()).getTime() / 1000);
  if (!user) {
    log('session: issued cookie did not verify');
    return text(502, 'sign-in service unavailable');
  }
  if (nowSeconds - user.authTime > SIGN_IN_MAX_AGE_SECONDS)
    return text(401, 'sign in again');

  return new Response(null, {
    status: 204,
    headers: {
      ...noStore,
      'set-cookie': sessionCookie(cookie, {domain: deps.domain}),
    },
  });
}

/**
 * POST /api/logout (a form): revokes the user's sessions everywhere, clears
 * the cookie, and sends the browser to the checked `return` address.
 */
export async function logout(
  request: Request,
  deps: SessionDeps,
): Promise<Response> {
  const log = deps.log ?? console.warn;
  if (!isSameOrigin(request, deps.origin))
    return text(403, 'cross-site request');

  let returnTo: string | null = null;
  try {
    const value = (await request.formData()).get('return');
    returnTo = typeof value === 'string' ? value : null;
  } catch {
    // No form body: fall back to the home page.
  }

  const user = await deps.auth.getUser(request);
  if (user) {
    try {
      await deps.toolkit.revokeSessions(user.uid);
    } catch (error) {
      // The cookie is cleared regardless; other sessions expire on their own.
      log(
        `logout: ${error instanceof IdentityToolkitError ? error.message : 'unexpected error'}`,
      );
    }
  }

  return new Response(null, {
    status: 303,
    headers: {
      ...noStore,
      location: safeReturnUrl(returnTo, deps.domain),
      'set-cookie': clearedSessionCookie({domain: deps.domain}),
    },
  });
}

/**
 * The user, only if the session has not been revoked: the user still exists,
 * is not disabled, and signed in after the last revocation (logout or
 * deletion elsewhere). Local cookie verification cannot see revocation, so
 * every sensitive action goes through this. Null when unknown or revoked.
 */
export async function currentUnrevokedUser(
  request: Request,
  deps: SessionDeps,
): Promise<User | null> {
  const user = await deps.auth.getUser(request);
  if (!user) return null;
  const record = await deps.toolkit.lookupUser(user.uid);
  if (!record || record.disabled) return null;
  if (record.validSince !== undefined && user.authTime < record.validSince)
    return null;
  return user;
}

/**
 * POST /api/account/delete (a form with `confirm=delete`): deletes the user
 * from Identity Platform after a revocation check, clears the cookie and
 * goes to the home page. A revoked or unknown session only loses its cookie.
 */
export async function deleteAccount(
  request: Request,
  deps: SessionDeps,
): Promise<Response> {
  const log = deps.log ?? console.warn;
  if (!isSameOrigin(request, deps.origin))
    return text(403, 'cross-site request');

  let confirmed = false;
  try {
    confirmed = (await request.formData()).get('confirm') === 'delete';
  } catch {
    // No form body.
  }
  if (!confirmed) return text(400, 'confirmation missing');

  const home = `https://${deps.domain}/`;
  const cleared = {
    ...noStore,
    'set-cookie': clearedSessionCookie({domain: deps.domain}),
  };
  const failed = (error: unknown, message: string) => {
    log(
      `delete account: ${error instanceof IdentityToolkitError ? error.message : 'unexpected error'}`,
    );
    return text(502, message);
  };

  let user: User | null;
  try {
    user = await currentUnrevokedUser(request, deps);
  } catch (error) {
    return failed(
      error,
      'account service unavailable; nothing was deleted, please try again',
    );
  }
  if (!user) {
    return new Response(null, {
      status: 303,
      headers: {...cleared, location: `https://${deps.domain}/login`},
    });
  }
  try {
    // Deleting the user ends every session for sensitive actions: lookups of
    // the uid find nothing from now on.
    await deps.toolkit.deleteUser(user.uid);
  } catch (error) {
    // A timeout may hide a deletion that went through.
    return failed(
      error,
      'the account may not have been deleted; please reload the account page and try again',
    );
  }
  return new Response(null, {
    status: 303,
    headers: {...cleared, location: `${home}?deleted=1`},
  });
}

/** What GET /api/me returns: the public profile, never the cookie or token. */
export interface Me {
  user: Pick<User, 'uid' | 'name' | 'email' | 'picture'> | null;
}

export async function me(
  request: Request,
  deps: Pick<SessionDeps, 'auth'>,
): Promise<Response> {
  const user = await deps.auth.getUser(request);
  const body: Me = {
    user: user && {
      uid: user.uid,
      name: user.name,
      email: user.email,
      picture: user.picture,
    },
  };
  return Response.json(body, {headers: {...noStore, vary: 'Cookie'}});
}
