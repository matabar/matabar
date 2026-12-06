/** Where the login lives and which project issues the session cookie. */
export interface AuthConfig {
  /** GCP project that runs Identity Platform; the cookie's audience. */
  projectId: string;
  /**
   * The site's host: the cookie is host-only on it, and return addresses must
   * be on it.
   */
  domain: string;
  /** Absolute address of the login page. */
  loginUrl: string;
}

/** The matabar.online deployment. These values are public. */
export const matabar: AuthConfig = {
  projectId: 'matabar-online-prod',
  domain: 'matabar.online',
  loginUrl: 'https://matabar.online/login',
};

/**
 * Cookie name. `__Host-` makes browsers accept it only with `Secure`, `Path=/`
 * and no `Domain`, from an HTTPS page: it is sent to matabar.online alone, and
 * no subdomain can set or overwrite it.
 */
export const SESSION_COOKIE_NAME = '__Host-matabar-session';

/**
 * The cookie before #301, set with `Domain=matabar.online` for every
 * subdomain. Never read; sign-in and sign-out expire it.
 */
export const LEGACY_SESSION_COOKIE_NAME = '__Secure-matabar-session';

/** Fourteen days, the lifetime of the Identity Platform session cookie. */
export const SESSION_MAX_AGE_SECONDS = 14 * 24 * 60 * 60;
