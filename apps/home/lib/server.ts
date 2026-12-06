// Server only (it reads request headers). One instance per server process:
// the key cache and the access token are shared.
import {
  createAuth,
  googleSessionKeys,
  matabar,
  type Auth,
  type User,
} from './auth';
import {headers} from 'next/headers';

import type {AccountDeps} from './account';
import {firestoreDatabase} from './db/firestore';
import {memoryDatabase} from './db/memory';
import type {Database} from './db/types';
import {identityToolkit, type IdentityToolkit} from './identity-toolkit';
import type {SessionDeps} from './auth/session';

/**
 * Local development has no real credentials: Identity Platform accepts sign-ins
 * only from https://matabar.online. With `HOME_DEV_USER=<name>` under
 * `next dev`, every request is signed in as that fake user instead. It never
 * applies to a production build.
 */
export function devUser(
  env: Record<string, string | undefined> = process.env,
): User | null {
  const name = env.HOME_DEV_USER;
  if (env.NODE_ENV !== 'development' || !name) return null;
  const now = Math.floor(Date.now() / 1000);
  return {
    uid: 'dev-user',
    name,
    email: 'dev@example.invalid',
    authTime: now,
    issuedAt: now,
    expiresAt: now + 3600,
  };
}

function withDevUser(auth: Auth): Auth {
  return {
    getUser: async request => devUser() ?? auth.getUser(request),
    requireUser: async request => devUser() ?? auth.requireUser(request),
  };
}

/**
 * With the development user, the admin calls (revoke, lookup, delete) succeed
 * without Google so the account page can be exercised locally. Creating a
 * session still needs the real service.
 */
function withDevToolkit(toolkit: IdentityToolkit): IdentityToolkit {
  if (!devUser()) return toolkit;
  return {
    createSessionCookie: (idToken, validSeconds) =>
      toolkit.createSessionCookie(idToken, validSeconds),
    revokeSessions: async () => {},
    lookupUser: async () => ({disabled: false}),
    deleteUser: async () => {},
  };
}

const keys = googleSessionKeys();

export const auth = withDevUser(createAuth({keys}));

export const sessionDeps: SessionDeps = {
  // `next dev` serves http://localhost:$PORT (3000); production only accepts the site.
  origin:
    process.env.NODE_ENV === 'development'
      ? `http://localhost:${process.env.PORT ?? '3000'}`
      : `https://${matabar.domain}`,
  domain: matabar.domain,
  projectId: matabar.projectId,
  auth,
  keys,
  toolkit: withDevToolkit(identityToolkit({projectId: matabar.projectId})),
};

/**
 * Firestore on the site; with the development user, an in-memory database that
 * lives as long as the `next dev` process. The Firestore client is built on
 * the first call that reaches it.
 */
const db: Database = devUser()
  ? memoryDatabase()
  : firestoreDatabase({projectId: matabar.projectId});

export const accountDeps: AccountDeps = {...sessionDeps, db};

/** The signed-in user of the current server component render, or null. */
export async function currentUser(): Promise<User | null> {
  return auth.getUser(
    new Request(`https://${matabar.domain}/`, {headers: await headers()}),
  );
}
