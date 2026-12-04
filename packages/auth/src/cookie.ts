import {SESSION_COOKIE_NAME, SESSION_MAX_AGE_SECONDS} from './config';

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

interface CookieOptions {
  /** Registrable domain, for example `matabar.online`. */
  domain: string;
  maxAgeSeconds?: number;
}

/**
 * A `Set-Cookie` value for the session: sent to the domain and every
 * subdomain, never readable by scripts, HTTPS only, and sent on top-level
 * navigations from other sites (Lax) but not on their sub-requests.
 */
export function sessionCookie(
  value: string,
  {domain, maxAgeSeconds = SESSION_MAX_AGE_SECONDS}: CookieOptions,
): string {
  return [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(value)}`,
    `Domain=${domain}`,
    'Path=/',
    `Max-Age=${maxAgeSeconds}`,
    'HttpOnly',
    'Secure',
    'SameSite=Lax',
  ].join('; ');
}

/** A `Set-Cookie` value that removes the session cookie. */
export function clearedSessionCookie({
  domain,
}: Pick<CookieOptions, 'domain'>): string {
  return sessionCookie('', {domain, maxAgeSeconds: 0});
}
