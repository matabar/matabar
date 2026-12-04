/** Where the shared login lives and which project issues the session cookie. */
export interface AuthConfig {
  /** GCP project that runs Identity Platform; the cookie's audience. */
  projectId: string;
  /** Registrable domain the cookie is set for; return addresses must be on it. */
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
 * Cookie name. `__Secure-` makes browsers accept it only with `Secure` from an
 * HTTPS page; `__Host-` would forbid the `Domain` attribute that lets every
 * subdomain read it.
 */
export const SESSION_COOKIE_NAME = '__Secure-matabar-session';

/** Fourteen days, the lifetime of the Identity Platform session cookie. */
export const SESSION_MAX_AGE_SECONDS = 14 * 24 * 60 * 60;
