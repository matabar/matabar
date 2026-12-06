import {
  LEGACY_SESSION_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
} from './config';

/** Returns the first value of cookie `name` in a `Cookie` header, or undefined. */
export function readCookie(
  header: string | null | undefined,
  name: string,
): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    if (part.slice(0, index).trim() !== name) continue;
    const value = part.slice(index + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/** Reads the session cookie from a standard web request. */
export function readSessionCookie(request: Request): string | undefined {
  return readCookie(request.headers.get('cookie'), SESSION_COOKIE_NAME);
}

/**
 * A `Set-Cookie` value for the session: host-only (no `Domain`, so sent to
 * this host alone), never readable by scripts, HTTPS only, and sent on
 * top-level navigations from other sites (Lax) but not on their sub-requests.
 */
export function sessionCookie(
  value: string,
  maxAgeSeconds = SESSION_MAX_AGE_SECONDS,
): string {
  return [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(value)}`,
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
    'HttpOnly',
    'Secure',
    'SameSite=Lax',
  ].join('; ');
}

/** A `Set-Cookie` value that removes the session cookie. */
export function clearedSessionCookie(): string {
  return sessionCookie('', 0);
}

/**
 * A `Set-Cookie` value that removes the pre-#301 cookie, which was set for
 * `domain` and its subdomains; a browser removes it only when `Domain` and
 * `Path` match the ones it was set with.
 */
export function clearedLegacySessionCookie(domain: string): string {
  return [
    `${LEGACY_SESSION_COOKIE_NAME}=`,
    `Domain=${domain}`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    'Secure',
    'SameSite=Lax',
  ].join('; ');
}
