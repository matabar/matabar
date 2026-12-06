// What the session and account tests share: a signing key standing in for
// Google's, session cookies signed with it, a fake Identity Platform client,
// the dependencies of lib/auth/session and lib/account, and form requests.
import {
  createAuth,
  LEGACY_SESSION_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  type KeyResolver,
} from '../../lib/auth';
import {generateKeyPair, SignJWT} from 'jose';

import type {AccountDeps} from '../../lib/account';
import {memoryDatabase} from '../../lib/db/memory';
import type {Database} from '../../lib/db/types';
import type {IdentityToolkit, UserRecord} from '../../lib/identity-toolkit';

export const projectId = 'matabar-online-prod';
export const domain = 'matabar.online';
export const origin = 'https://matabar.online';
export const NOW = new Date('2026-12-03T12:00:00Z');
export const nowSeconds = Math.floor(NOW.getTime() / 1000);

const pair = await generateKeyPair('RS256');
export const keys: KeyResolver = async ({kid}) =>
  kid === 'k' ? pair.publicKey : undefined;

/** A session cookie as Identity Platform would issue it, signed with the test key. */
export function sessionCookieFor(
  authTime: number,
  uid = 'uid-1',
  name = 'Test Person',
) {
  return new SignJWT({auth_time: authTime, name, email: 'person@example.com'})
    .setProtectedHeader({alg: 'RS256', kid: 'k'})
    .setIssuer(`https://session.firebase.google.com/${projectId}`)
    .setAudience(projectId)
    .setSubject(uid)
    .setIssuedAt(nowSeconds)
    .setExpirationTime(nowSeconds + 14 * 24 * 3600)
    .sign(pair.privateKey);
}

export interface FakeToolkit extends IdentityToolkit {
  created: string[];
  revoked: string[];
  deleted: string[];
  /** What `lookupUser` answers; `deleteUser` sets it to null. */
  record: UserRecord | null;
}

export function fakeToolkit(
  issue: () => Promise<string> = async () => 'unused',
): FakeToolkit {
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
      toolkit.record = null;
    },
  };
  return toolkit;
}

export function deps(
  toolkit: IdentityToolkit,
  logs: string[] = [],
  {
    db = memoryDatabase(),
    now = () => NOW,
  }: {db?: Database; now?: () => Date} = {},
): AccountDeps {
  return {
    db,
    origin,
    domain,
    projectId,
    keys,
    auth: createAuth({keys, currentDate: now}),
    toolkit,
    now,
    log: message => logs.push(message),
  };
}

/** The pre-#301 cookie, expired on the domain it was set for. */
export const legacyCleared = `${LEGACY_SESSION_COOKIE_NAME}=; Domain=matabar.online; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;

/** The session cookie, expired. */
export const sessionCleared = `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;

/** The response's `Set-Cookie` header lines. */
export const setCookies = (response: Response) =>
  response.headers.getSetCookie();

export const withCookie = (cookie: string) => ({
  cookie: `${SESSION_COOKIE_NAME}=${cookie}`,
});

/** A same-origin form POST to `path`. */
export const formPost = (
  path: string,
  fields: Record<string, string>,
  headers: Record<string, string> = {},
) =>
  new Request(`${origin}${path}`, {
    method: 'POST',
    headers: {origin, ...headers},
    body: new URLSearchParams(fields),
  });
