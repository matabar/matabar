import {beforeAll, describe, expect, test} from 'bun:test';
import {
  createAuth,
  LEGACY_SESSION_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  type KeyResolver,
} from '../../lib/auth';
import {generateKeyPair, SignJWT, type CryptoKey} from 'jose';
import {existsSync} from 'node:fs';
import {join} from 'node:path';

import {devUser} from '../../lib/server';
import {
  identityToolkit,
  IdentityToolkitError,
  type IdentityToolkit,
  type UserRecord,
} from '../../lib/identity-toolkit';
import {deleteAccount, type AccountDeps} from '../../lib/account';
import {memoryDatabase} from '../../lib/db/memory';
import {
  createSession,
  currentUnrevokedUser,
  logout,
  SIGN_IN_MAX_AGE_SECONDS,
} from '../../lib/auth/session';

const projectId = 'matabar-online-prod';
const domain = 'matabar.online';
const origin = 'https://matabar.online';
const NOW = new Date('2026-12-03T12:00:00Z');
const nowSeconds = Math.floor(NOW.getTime() / 1000);

let privateKey: CryptoKey;
let keys: KeyResolver;

beforeAll(async () => {
  const pair = await generateKeyPair('RS256');
  privateKey = pair.privateKey;
  keys = async ({kid}) => (kid === 'k' ? pair.publicKey : undefined);
});

/** A session cookie as Identity Platform would issue it, signed with the test key. */
function sessionCookieFor(authTime: number, uid = 'uid-1') {
  return new SignJWT({
    auth_time: authTime,
    name: 'Test Person',
    email: 'person@example.com',
  })
    .setProtectedHeader({alg: 'RS256', kid: 'k'})
    .setIssuer(`https://session.firebase.google.com/${projectId}`)
    .setAudience(projectId)
    .setSubject(uid)
    .setIssuedAt(nowSeconds)
    .setExpirationTime(nowSeconds + 14 * 24 * 3600)
    .sign(privateKey);
}

interface FakeToolkit extends IdentityToolkit {
  created: string[];
  revoked: string[];
  deleted: string[];
  record: UserRecord | null;
}

function fakeToolkit(issue: () => Promise<string>): FakeToolkit {
  const toolkit: FakeToolkit = {
    created: [],
    revoked: [],
    deleted: [],
    record: {disabled: false},
    async createSessionCookie(idToken) {
      toolkit.created.push(idToken);
      return issue();
    },
    async revokeSessions(uid) {
      toolkit.revoked.push(uid);
    },
    async lookupUser() {
      return toolkit.record;
    },
    async deleteUser(uid) {
      toolkit.deleted.push(uid);
    },
  };
  return toolkit;
}

function deps(toolkit: IdentityToolkit, logs: string[] = []): AccountDeps {
  return {
    db: memoryDatabase(),
    origin,
    domain,
    projectId,
    keys,
    auth: createAuth({keys, currentDate: () => NOW}),
    toolkit,
    now: () => NOW,
    log: message => logs.push(message),
  };
}

/** The pre-#301 cookie, expired on the domain it was set for. */
const legacyCleared = `${LEGACY_SESSION_COOKIE_NAME}=; Domain=matabar.online; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;

/** The response's `Set-Cookie` header lines. */
const setCookies = (response: Response) => response.headers.getSetCookie();

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request(`${origin}/api/session`, {
    method: 'POST',
    headers: {origin, 'content-type': 'application/json', ...headers},
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

describe('POST /api/session', () => {
  test('sets the 14-day host-only cookie from a recent sign-in and expires the old one', async () => {
    const cookie = await sessionCookieFor(nowSeconds - 10);
    const toolkit = fakeToolkit(async () => cookie);
    const response = await createSession(
      post({idToken: 'id-token'}),
      deps(toolkit),
    );

    expect(response.status).toBe(204);
    expect(toolkit.created).toEqual(['id-token']);
    const [setCookie = '', ...rest] = setCookies(response);
    expect(rest).toEqual([legacyCleared]);
    expect(setCookie).toStartWith(`${SESSION_COOKIE_NAME}=`);
    expect(setCookie).not.toContain('Domain=');
    for (const part of [
      'Path=/',
      'Max-Age=1209600',
      'HttpOnly',
      'Secure',
      'SameSite=Lax',
    ]) {
      expect(setCookie).toContain(part);
    }
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  test('rejects a cross-site or origin-less request before calling Google', async () => {
    const toolkit = fakeToolkit(async () => 'unused');
    for (const headers of [
      {origin: 'https://evil.example'},
      {origin: 'https://app.matabar.online'},
      {origin: ''},
    ]) {
      const response = await createSession(
        post({idToken: 't'}, headers),
        deps(toolkit),
      );
      expect(response.status).toBe(403);
    }
    const noOrigin = new Request(`${origin}/api/session`, {
      method: 'POST',
      headers: {'content-type': 'application/json'},
      body: JSON.stringify({idToken: 't'}),
    });
    expect((await createSession(noOrigin, deps(toolkit))).status).toBe(403);
    expect(toolkit.created).toEqual([]);
  });

  test('rejects a body that is not JSON with an ID token', async () => {
    const toolkit = fakeToolkit(async () => 'unused');
    expect(
      (
        await createSession(
          post('idToken=t', {
            'content-type': 'application/x-www-form-urlencoded',
          }),
          deps(toolkit),
        )
      ).status,
    ).toBe(415);
    expect((await createSession(post('{not json'), deps(toolkit))).status).toBe(
      400,
    );
    expect((await createSession(post({}), deps(toolkit))).status).toBe(400);
    expect(
      (await createSession(post({idToken: 'x'.repeat(10_000)}), deps(toolkit)))
        .status,
    ).toBe(400);
    expect(toolkit.created).toEqual([]);
  });

  test('refuses a session from an old sign-in', async () => {
    const cookie = await sessionCookieFor(
      nowSeconds - SIGN_IN_MAX_AGE_SECONDS - 1,
    );
    const response = await createSession(
      post({idToken: 't'}),
      deps(fakeToolkit(async () => cookie)),
    );
    expect(response.status).toBe(401);
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  test('maps an ID token Google refuses to 401, and other failures to 502, without logging the token', async () => {
    const logs: string[] = [];
    const refused = fakeToolkit(async () => {
      throw new IdentityToolkitError('createSessionCookie', 400);
    });
    expect(
      (
        await createSession(
          post({idToken: 'secret-id-token'}),
          deps(refused, logs),
        )
      ).status,
    ).toBe(401);

    const down = fakeToolkit(async () => {
      throw new IdentityToolkitError('createSessionCookie', 503);
    });
    expect(
      (
        await createSession(
          post({idToken: 'secret-id-token'}),
          deps(down, logs),
        )
      ).status,
    ).toBe(502);

    const forged = fakeToolkit(async () => 'not-a-session-cookie');
    expect(
      (
        await createSession(
          post({idToken: 'secret-id-token'}),
          deps(forged, logs),
        )
      ).status,
    ).toBe(502);

    expect(logs.length).toBe(3);
    expect(logs.join('\n')).not.toContain('secret-id-token');
  });
});

const logoutRequest = (
  fields: Record<string, string>,
  headers: Record<string, string> = {},
) =>
  new Request(`${origin}/api/logout`, {
    method: 'POST',
    headers: {origin, ...headers},
    body: new URLSearchParams(fields),
  });

describe('POST /api/logout', () => {
  test("revokes the user's sessions, clears both cookies and returns to a checked address", async () => {
    const cookie = await sessionCookieFor(nowSeconds - 60, 'uid-9');
    const toolkit = fakeToolkit(async () => 'unused');
    const response = await logout(
      logoutRequest(
        {return: 'https://matabar.online/x'},
        {cookie: `${SESSION_COOKIE_NAME}=${cookie}`},
      ),
      deps(toolkit),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('https://matabar.online/x');
    expect(setCookies(response)).toEqual([
      `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`,
      legacyCleared,
    ]);
    expect(toolkit.revoked).toEqual(['uid-9']);
  });

  test('never redirects to another host, subdomains included', async () => {
    for (const target of [
      'https://evil.example/',
      '//evil.example',
      'https://matabar.online.evil.example/',
      'https://app.matabar.online/x',
    ]) {
      const response = await logout(
        logoutRequest({return: target}),
        deps(fakeToolkit(async () => 'unused')),
      );
      expect(response.headers.get('location')).toBe('https://matabar.online/');
    }
  });

  test('rejects a cross-site request and keeps the session', async () => {
    const toolkit = fakeToolkit(async () => 'unused');
    const response = await logout(
      logoutRequest({}, {origin: 'https://evil.example'}),
      deps(toolkit),
    );
    expect(response.status).toBe(403);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(toolkit.revoked).toEqual([]);
  });

  test('still clears the cookie when revocation fails', async () => {
    const cookie = await sessionCookieFor(nowSeconds - 60);
    const toolkit = fakeToolkit(async () => 'unused');
    toolkit.revokeSessions = async () => {
      throw new IdentityToolkitError('revokeSessions', 503);
    };
    const response = await logout(
      logoutRequest({}, {cookie: `${SESSION_COOKIE_NAME}=${cookie}`}),
      deps(toolkit, []),
    );
    expect(response.status).toBe(303);
    expect(setCookies(response)).toEqual([
      `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`,
      legacyCleared,
    ]);
  });
});

describe('GET /api/me', () => {
  test('is gone, so Next.js answers 404', () => {
    // No subdomain app is left to ask "who am I" (#301).
    const api = join(import.meta.dir, '../../app/api');
    expect(existsSync(join(api, 'me'))).toBe(false);
    expect(existsSync(join(api, 'session/route.ts'))).toBe(true);
  });
});

describe('identity toolkit client', () => {
  test('uses a metadata-server token and the documented admin endpoints', async () => {
    const calls: Array<{url: string; init?: RequestInit}> = [];
    const fetcher = async (url: string, init?: RequestInit) => {
      calls.push({url, init});
      if (url.includes('metadata.google.internal'))
        return Response.json({access_token: 'at', expires_in: 3600});
      if (url.endsWith(':createSessionCookie'))
        return Response.json({sessionCookie: 'cookie'});
      return Response.json({});
    };
    const toolkit = identityToolkit({
      projectId,
      fetch: fetcher,
      now: () => NOW.getTime(),
    });

    expect(await toolkit.createSessionCookie('id', 1209600)).toBe('cookie');
    await toolkit.revokeSessions('uid-1');

    const [token, create, revoke] = calls;
    expect(token?.init?.headers).toEqual({'Metadata-Flavor': 'Google'});
    expect(create?.url).toBe(
      `https://identitytoolkit.googleapis.com/v1/projects/${projectId}:createSessionCookie`,
    );
    expect(JSON.parse(String(create?.init?.body))).toEqual({
      idToken: 'id',
      validDuration: '1209600',
    });
    expect(revoke?.url).toBe(
      `https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:update`,
    );
    expect(JSON.parse(String(revoke?.init?.body))).toEqual({
      localId: 'uid-1',
      validSince: String(nowSeconds),
    });
    expect(calls.length).toBe(3); // the token is cached
  });

  test('reports only the status of a failed call', async () => {
    const toolkit = identityToolkit({
      projectId,
      fetch: async url =>
        url.includes('metadata')
          ? Response.json({access_token: 'at', expires_in: 3600})
          : new Response('echo id-token', {status: 400}),
    });
    const error = await toolkit
      .createSessionCookie('id-token', 60)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(IdentityToolkitError);
    expect((error as IdentityToolkitError).status).toBe(400);
    expect((error as Error).message).not.toContain('id-token');
  });
});

describe('development user', () => {
  test('applies only under next dev with HOME_DEV_USER set', () => {
    expect(devUser({NODE_ENV: 'development', HOME_DEV_USER: 'Ada'})?.name).toBe(
      'Ada',
    );
    expect(devUser({NODE_ENV: 'production', HOME_DEV_USER: 'Ada'})).toBeNull();
    expect(devUser({NODE_ENV: 'test', HOME_DEV_USER: 'Ada'})).toBeNull();
    expect(devUser({NODE_ENV: 'development'})).toBeNull();
  });
});

const withCookie = (cookie: string) => ({
  cookie: `${SESSION_COOKIE_NAME}=${cookie}`,
});

const deleteRequest = (
  fields: Record<string, string>,
  headers: Record<string, string> = {},
) =>
  new Request(`${origin}/api/account/delete`, {
    method: 'POST',
    headers: {origin, ...headers},
    body: new URLSearchParams(fields),
  });

describe('revocation check', () => {
  test('accepts a session signed in after the last revocation', async () => {
    const cookie = await sessionCookieFor(nowSeconds - 60);
    const toolkit = fakeToolkit(async () => 'unused');
    toolkit.record = {validSince: nowSeconds - 60, disabled: false};
    const request = new Request(origin, {headers: withCookie(cookie)});
    expect((await currentUnrevokedUser(request, deps(toolkit)))?.uid).toBe(
      'uid-1',
    );
  });

  test('refuses a revoked, disabled or deleted user', async () => {
    const cookie = await sessionCookieFor(nowSeconds - 60);
    const request = new Request(origin, {headers: withCookie(cookie)});
    for (const record of [
      {validSince: nowSeconds - 59, disabled: false},
      {disabled: true},
      null,
    ]) {
      const toolkit = fakeToolkit(async () => 'unused');
      toolkit.record = record;
      expect(await currentUnrevokedUser(request, deps(toolkit))).toBeNull();
    }
  });
});

describe('POST /api/account/delete', () => {
  test('deletes the user, clears the cookie and goes home', async () => {
    const cookie = await sessionCookieFor(nowSeconds - 60, 'uid-7');
    const toolkit = fakeToolkit(async () => 'unused');
    const response = await deleteAccount(
      deleteRequest({confirm: 'delete'}, withCookie(cookie)),
      deps(toolkit),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(
      'https://matabar.online/?deleted=1',
    );
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(toolkit.deleted).toEqual(['uid-7']);
  });

  test('a revoked session cannot delete: it only loses its cookie', async () => {
    const cookie = await sessionCookieFor(nowSeconds - 60);
    const toolkit = fakeToolkit(async () => 'unused');
    toolkit.record = {validSince: nowSeconds, disabled: false};
    const response = await deleteAccount(
      deleteRequest({confirm: 'delete'}, withCookie(cookie)),
      deps(toolkit),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(
      'https://matabar.online/login',
    );
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
    expect(toolkit.deleted).toEqual([]);
  });

  test("needs the confirmation, a signed-in session and the site's origin", async () => {
    const cookie = await sessionCookieFor(nowSeconds - 60);
    const toolkit = fakeToolkit(async () => 'unused');
    expect(
      (
        await deleteAccount(
          deleteRequest({}, withCookie(cookie)),
          deps(toolkit),
        )
      ).status,
    ).toBe(400);
    const crossSite = await deleteAccount(
      deleteRequest(
        {confirm: 'delete'},
        {...withCookie(cookie), origin: 'https://evil.example'},
      ),
      deps(toolkit),
    );
    expect(crossSite.status).toBe(403);
    const anonymous = await deleteAccount(
      deleteRequest({confirm: 'delete'}),
      deps(toolkit),
    );
    expect(anonymous.headers.get('location')).toBe(
      'https://matabar.online/login',
    );
    expect(toolkit.deleted).toEqual([]);
  });

  test('reports a failure without deleting or logging personal data', async () => {
    const cookie = await sessionCookieFor(nowSeconds - 60);
    const logs: string[] = [];
    const toolkit = fakeToolkit(async () => 'unused');
    toolkit.lookupUser = async () => {
      throw new IdentityToolkitError('lookupUser', 503);
    };
    const response = await deleteAccount(
      deleteRequest({confirm: 'delete'}, withCookie(cookie)),
      deps(toolkit, logs),
    );
    expect(response.status).toBe(502);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(toolkit.deleted).toEqual([]);
    expect(logs.join('\n')).not.toContain('person@example.com');
  });

  test('reports a failed deletion as possibly incomplete and keeps the cookie', async () => {
    const cookie = await sessionCookieFor(nowSeconds - 60, 'uid-8');
    const logs: string[] = [];
    const toolkit = fakeToolkit(async () => 'unused');
    const looked: string[] = [];
    toolkit.lookupUser = async uid => {
      looked.push(uid);
      return {disabled: false};
    };
    toolkit.deleteUser = async () => {
      throw new IdentityToolkitError('deleteUser', 504);
    };
    const response = await deleteAccount(
      deleteRequest({confirm: 'delete'}, withCookie(cookie)),
      deps(toolkit, logs),
    );
    expect(response.status).toBe(502);
    expect(await response.text()).toContain('may not have been deleted');
    expect(response.headers.get('set-cookie')).toBeNull();
    // The revocation check, then the step's check that the user remains.
    expect(looked).toEqual(['uid-8', 'uid-8']);
    expect(logs).toEqual([
      'delete account: identity platform user: identity toolkit deleteUser: HTTP 504',
    ]);
  });

  test('finishes when a failed call had deleted the user, and on a retry', async () => {
    const cookie = await sessionCookieFor(nowSeconds - 60, 'uid-9');
    const toolkit = fakeToolkit(async () => 'unused');
    let gone = false;
    let failures = 1;
    toolkit.lookupUser = async () => (gone ? null : {disabled: false});
    toolkit.deleteUser = async () => {
      if (failures-- > 0) throw new IdentityToolkitError('deleteUser', 504);
      gone = true;
    };
    const request = () =>
      deleteRequest({confirm: 'delete'}, withCookie(cookie));

    // The first attempt fails while the user remains; the retry finishes.
    expect((await deleteAccount(request(), deps(toolkit))).status).toBe(502);
    const retry = await deleteAccount(request(), deps(toolkit));
    expect(retry.headers.get('location')).toBe(
      'https://matabar.online/?deleted=1',
    );
    expect(gone).toBe(true);

    // A call that timed out after Google deleted the user still finishes.
    const timedOut = fakeToolkit(async () => 'unused');
    let deleted = false;
    timedOut.lookupUser = async () => (deleted ? null : {disabled: false});
    timedOut.deleteUser = async () => {
      deleted = true;
      throw new IdentityToolkitError('deleteUser', 504);
    };
    const finished = await deleteAccount(request(), deps(timedOut));
    expect(finished.headers.get('location')).toBe(
      'https://matabar.online/?deleted=1',
    );
    expect(finished.headers.get('set-cookie')).toContain('Max-Age=0');
  });
});

describe('identity toolkit lookups and deletion', () => {
  test('reads validSince and disabled, and null for an unknown user', async () => {
    let users: unknown[] | undefined = [
      {localId: 'u', validSince: '1700000000', disabled: true},
    ];
    const bodies: unknown[] = [];
    const fetcher = async (url: string, init?: RequestInit) => {
      if (url.includes('metadata'))
        return Response.json({access_token: 'at', expires_in: 3600});
      bodies.push({url, body: JSON.parse(String(init?.body))});
      return Response.json(url.endsWith('accounts:lookup') ? {users} : {});
    };
    const toolkit = identityToolkit({projectId, fetch: fetcher});
    expect(await toolkit.lookupUser('u')).toEqual({
      validSince: 1700000000,
      disabled: true,
    });
    users = undefined;
    expect(await toolkit.lookupUser('u')).toBeNull();
    await toolkit.deleteUser('u');
    expect(bodies).toEqual([
      {
        url: `https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:lookup`,
        body: {localId: ['u']},
      },
      {
        url: `https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:lookup`,
        body: {localId: ['u']},
      },
      {
        url: `https://identitytoolkit.googleapis.com/v1/projects/${projectId}/accounts:delete`,
        body: {localId: 'u'},
      },
    ]);
  });
});
