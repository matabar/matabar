import {matabar, type AuthConfig} from './config';
import {readSessionCookie} from './cookie';
import {googleSessionKeys, type KeyResolver} from './keys';
import {loginUrl, publicUrl} from './return-url';
import {verifySessionCookie, type User} from './verify';

export {
  LEGACY_SESSION_COOKIE_NAME,
  matabar,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  type AuthConfig,
} from './config';
export {
  clearedLegacySessionCookie,
  clearedSessionCookie,
  readCookie,
  readSessionCookie,
  sessionCookie,
} from './cookie';
export {googleSessionKeys, SESSION_KEYS_URL, type KeyResolver} from './keys';
export {loginUrl, publicUrl, safeReturnUrl} from './return-url';
export {
  CLOCK_TOLERANCE_SECONDS,
  verifySessionCookie,
  type User,
  type VerifyOptions,
} from './verify';

export interface Auth {
  /** The user of a request's session cookie, or null. */
  getUser(request: Request): Promise<User | null>;
  /**
   * The user, or a `303` redirect to the login page that returns to the
   * request's address afterwards. Return the response as is when you get one.
   */
  requireUser(request: Request): Promise<User | Response>;
}

export interface CreateAuthOptions extends Partial<AuthConfig> {
  /** Key source; Google's published session cookie keys by default. */
  keys?: KeyResolver;
  /** Clock for tests. */
  currentDate?: () => Date;
}

/**
 * Session helpers for an app on the domain. Framework-neutral: they take a
 * standard `Request`, so they work in Next.js route handlers and server
 * components (build one from the headers), Bun.serve, Hono and the like.
 */
export function createAuth(options: CreateAuthOptions = {}): Auth {
  const config: AuthConfig = {
    projectId: options.projectId ?? matabar.projectId,
    domain: options.domain ?? matabar.domain,
    loginUrl: options.loginUrl ?? matabar.loginUrl,
  };
  const keys = options.keys ?? googleSessionKeys();

  const getUser = (request: Request) =>
    verifySessionCookie(readSessionCookie(request), {
      projectId: config.projectId,
      keys,
      currentDate: options.currentDate,
    });

  return {
    getUser,
    async requireUser(request) {
      const user = await getUser(request);
      if (user) return user;
      return new Response(null, {
        status: 303,
        headers: {
          location: loginUrl(publicUrl(request), config),
          'cache-control': 'no-store',
        },
      });
    },
  };
}
