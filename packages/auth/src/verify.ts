import {jwtVerify, type JWTPayload} from 'jose';

import type {KeyResolver} from './keys';

/** The signed-in person, as the session cookie states it. */
export interface User {
  /** Identity Platform user id. */
  uid: string;
  email?: string;
  emailVerified?: boolean;
  name?: string;
  picture?: string;
  /** When the person signed in (seconds since the epoch). */
  authTime: number;
  /** When the session cookie was created (seconds since the epoch). */
  issuedAt: number;
  /** When the session cookie expires (seconds since the epoch). */
  expiresAt: number;
}

export interface VerifyOptions {
  projectId: string;
  keys: KeyResolver;
  /** Clock for tests. */
  currentDate?: () => Date;
}

interface SessionClaims extends JWTPayload {
  auth_time?: unknown;
  email?: unknown;
  email_verified?: unknown;
  name?: unknown;
  picture?: unknown;
}

/** Clock difference tolerated between the issuer and this host. */
export const CLOCK_TOLERANCE_SECONDS = 5;

const optionalString = (value: unknown) =>
  typeof value === 'string' ? value : undefined;

/**
 * Verifies an Identity Platform session cookie locally (signature and claims,
 * no network call beyond the cached public keys) and returns the user, or null
 * for a missing, malformed, expired, tampered or foreign cookie. It does not
 * check revocation; that needs the Admin SDK (see the README).
 */
export async function verifySessionCookie(
  cookie: string | undefined,
  options: VerifyOptions,
): Promise<User | null> {
  if (!cookie) return null;
  try {
    const now = options.currentDate?.() ?? new Date();
    const {payload} = await jwtVerify<SessionClaims>(
      cookie,
      async header => {
        const key = await options.keys(header);
        if (!key) throw new Error('unknown key id');
        return key;
      },
      {
        algorithms: ['RS256'],
        issuer: `https://session.firebase.google.com/${options.projectId}`,
        audience: options.projectId,
        requiredClaims: ['sub', 'iat', 'exp', 'auth_time'],
        currentDate: now,
        clockTolerance: CLOCK_TOLERANCE_SECONDS,
      },
    );

    const latest = Math.floor(now.getTime() / 1000) + CLOCK_TOLERANCE_SECONDS;
    const {sub, iat, exp, auth_time: authTime} = payload;
    if (typeof sub !== 'string' || sub.length === 0 || sub.length > 128)
      return null;
    if (typeof authTime !== 'number' || authTime > latest) return null;
    if (typeof iat !== 'number' || iat > latest) return null;
    if (typeof exp !== 'number') return null;

    return {
      uid: sub,
      email: optionalString(payload.email),
      emailVerified:
        typeof payload.email_verified === 'boolean'
          ? payload.email_verified
          : undefined,
      name: optionalString(payload.name),
      picture: optionalString(payload.picture),
      authTime,
      issuedAt: iat,
      expiresAt: exp,
    };
  } catch {
    // Any verification failure means "not signed in". Never log the cookie.
    return null;
  }
}
