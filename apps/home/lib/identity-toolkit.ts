// Calls to the Identity Platform admin API as the Cloud Run service account.
// The token comes from the metadata server: the service has no key and reads
// no secret. The account's custom role allows exactly these calls
// (firebaseauth.users.createSession, .get, .update, .delete).

const API = 'https://identitytoolkit.googleapis.com/v1';
const METADATA_TOKEN_URL =
  'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';

/** An error from Google; carries the HTTP status only, never the body (it may echo a token). */
export class IdentityToolkitError extends Error {
  constructor(
    readonly operation: string,
    readonly status: number,
  ) {
    super(`identity toolkit ${operation}: HTTP ${status}`);
  }
}

export interface IdentityToolkit {
  /** Exchanges a fresh ID token for a session cookie valid for `validSeconds`. */
  createSessionCookie(idToken: string, validSeconds: number): Promise<string>;
  /** Ends every session of the user issued before now. */
  revokeSessions(uid: string): Promise<void>;
  /**
   * The user's revocation state and Google photo address, or null when the
   * user does not exist.
   */
  lookupUser(uid: string): Promise<UserRecord | null>;
  /** Removes the user from Identity Platform. */
  deleteUser(uid: string): Promise<void>;
}

export interface UserRecord {
  /** Sessions signed in before this time (seconds since the epoch) are revoked. */
  validSince?: number;
  disabled: boolean;
  /**
   * The photo address of the user's `google.com` provider entry, which Google
   * keeps current at each sign-in. Never the top-level `photoUrl` or the
   * cookie's `picture`, which are copied once and not refreshed.
   */
  googlePhotoUrl?: string;
}

/** The `photoUrl` of the `google.com` entry in `providerUserInfo`. */
function googlePhotoUrl(user: Record<string, unknown>): string | undefined {
  const providers = Array.isArray(user.providerUserInfo)
    ? (user.providerUserInfo as unknown[])
    : [];
  for (const provider of providers) {
    if (typeof provider !== 'object' || provider === null) continue;
    const {providerId, photoUrl} = provider as Record<string, unknown>;
    if (providerId === 'google.com' && typeof photoUrl === 'string')
      return photoUrl;
  }
  return undefined;
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

interface Options {
  projectId: string;
  fetch?: Fetch;
  now?: () => number;
}

/** A cached access token from the metadata server. */
function metadataToken(fetcher: Fetch, now: () => number) {
  let token: string | undefined;
  let expiresAt = 0;
  return async () => {
    if (token && now() < expiresAt) return token;
    const response = await fetcher(METADATA_TOKEN_URL, {
      headers: {'Metadata-Flavor': 'Google'},
    });
    if (!response.ok) throw new IdentityToolkitError('token', response.status);
    const body = (await response.json()) as {
      access_token: string;
      expires_in: number;
    };
    token = body.access_token;
    expiresAt = now() + (body.expires_in - 60) * 1000;
    return token;
  };
}

export function identityToolkit({
  projectId,
  fetch: fetcher = (u, i) => fetch(u, i),
  now = Date.now,
}: Options): IdentityToolkit {
  const accessToken = metadataToken(fetcher, now);

  async function call(
    operation: string,
    path: string,
    body: unknown,
  ): Promise<Record<string, unknown>> {
    const response = await fetcher(`${API}/projects/${projectId}${path}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${await accessToken()}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!response.ok)
      throw new IdentityToolkitError(operation, response.status);
    return (await response.json()) as Record<string, unknown>;
  }

  return {
    async createSessionCookie(idToken, validSeconds) {
      const body = await call('createSessionCookie', ':createSessionCookie', {
        idToken,
        validDuration: String(validSeconds),
      });
      if (typeof body.sessionCookie !== 'string')
        throw new IdentityToolkitError('createSessionCookie', 502);
      return body.sessionCookie;
    },
    async revokeSessions(uid) {
      // What the Admin SDK's revokeRefreshTokens does: sessions and refresh
      // tokens issued before validSince stop working.
      await call('revokeSessions', '/accounts:update', {
        localId: uid,
        validSince: String(Math.floor(now() / 1000)),
      });
    },
    async lookupUser(uid) {
      const body = await call('lookupUser', '/accounts:lookup', {
        localId: [uid],
      });
      const users = Array.isArray(body.users)
        ? (body.users as Array<Record<string, unknown>>)
        : [];
      const user = users[0];
      if (!user) return null;
      const validSince = Number(user.validSince);
      return {
        validSince: Number.isFinite(validSince) ? validSince : undefined,
        disabled: user.disabled === true,
        googlePhotoUrl: googlePhotoUrl(user),
      };
    },
    async deleteUser(uid) {
      await call('deleteUser', '/accounts:delete', {localId: uid});
    },
  };
}
