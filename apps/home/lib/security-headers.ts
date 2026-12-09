// The security headers of every page and route response of the site (#194,
// #200); the next.config.ts redirects answer without them. Independent of
// Next.js, so the tests import it directly: next.config.ts sets the static
// headers and proxy.ts the Content Security Policy, which carries a fresh nonce
// on every request.
//
// The policy is enforced (#200): scripts run only from a tag that carries the
// request's nonce, or that such a script added ('strict-dynamic'), never from
// an inline script without it. Browsers report what it blocks to
// /api/csp-report (lib/csp-report.ts). See docs/apps/home.md, "Security
// headers".

/** A CSP directive name and its source list. */
export type CspDirectives = Readonly<Record<string, readonly string[]>>;

/** Where browsers post CSP violation reports (a route of this app). */
export const CSP_REPORT_PATH = '/api/csp-report';

/** The Reporting API endpoint name that `report-to` refers to. */
const REPORT_GROUP = 'csp';

/**
 * The policy of every page, without its per-request part (see
 * {@link pagePolicy}). Sources outside 'self' are the ones the Firebase
 * sign-in on /login needs: the SDK loads Google's iframe library from
 * apis.google.com, calls the Identity Toolkit and Secure Token APIs, and frames
 * its helper at /__/auth/iframe on our own domain (frame-src 'self'). App Check
 * with reCAPTCHA Enterprise (#379) adds the reCAPTCHA scripts, frames and
 * calls, under the `/recaptcha/` paths Google's reCAPTCHA FAQ names, and the
 * App Check token exchange. They are in every page's policy, not only /login's:
 * links into /login are client-side navigations, after which the document
 * keeps the policy of the page it was loaded as.
 *
 * script-src has no 'unsafe-inline': {@link pagePolicy} adds the request's
 * nonce and 'strict-dynamic', so Next.js's scripts and the theme script run
 * because they carry the nonce, and the scripts they add (Next.js chunks, the
 * Google and reCAPTCHA libraries the Firebase SDKs load) because a trusted
 * script added them. Browsers that understand 'strict-dynamic' (every current
 * one) then ignore 'self' and the hosts; they stay for older ones. Styles keep
 * 'unsafe-inline': React and Radix set `style` attributes, which a nonce cannot
 * cover.
 */
export const siteDirectives: CspDirectives = {
  'default-src': ["'self'"],
  'script-src': [
    "'self'",
    'https://apis.google.com',
    'https://www.google.com/recaptcha/',
    'https://www.gstatic.com/recaptcha/',
  ],
  'style-src': ["'self'", "'unsafe-inline'"],
  'img-src': ["'self'", 'data:'],
  'font-src': ["'self'"],
  'connect-src': [
    "'self'",
    'https://identitytoolkit.googleapis.com',
    'https://securetoken.googleapis.com',
    'https://www.google.com/recaptcha/',
    'https://content-firebaseappcheck.googleapis.com',
  ],
  'frame-src': [
    "'self'",
    'https://www.google.com/recaptcha/',
    'https://recaptcha.google.com/recaptcha/',
  ],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  // Forms post only to this site; /api/logout returns to matabar.online alone.
  'form-action': ["'self'"],
  // No page may be framed (clickjacking); X-Frame-Options says the same.
  'frame-ancestors': ["'none'"],
};

/**
 * The enforced policy of the profile photo (`GET /api/account/photo`): an
 * image needs no source at all, so even a photo opened on its own runs
 * nothing, and it is never framed.
 */
export const photoDirectives: CspDirectives = {
  'default-src': ["'none'"],
  'frame-ancestors': ["'none'"],
};

/** The path of the profile photo, which gets {@link photoDirectives}. */
export const PHOTO_PATH = '/api/account/photo';

/**
 * Serialises directives, with the sources of each `extras` entry appended per
 * directive, so a page that needs more adds only its own sources (through
 * {@link pagePolicy}'s `extra` in {@link policyFor}; docs/apps/home.md, "Adding
 * sources").
 */
export function contentSecurityPolicy(
  directives: CspDirectives,
  ...extras: CspDirectives[]
): string {
  const all = [directives, ...extras];
  const names = [...new Set(all.flatMap(d => Object.keys(d)))];
  return names
    .map(name => {
      const sources = [...new Set(all.flatMap(d => d[name] ?? []))];
      return [name, ...sources].join(' ');
    })
    .join('; ');
}

/** Where violations are reported: `report-uri` and the Reporting API group. */
const REPORTING = `report-uri ${CSP_REPORT_PATH}; report-to ${REPORT_GROUP}`;

/** A nonce is base64 of this many random bytes (128 bits). */
const NONCE_BYTES = 16;

/** A fresh, unguessable nonce for one response. */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  return btoa(String.fromCharCode(...bytes));
}

/** The request header that carries the nonce to the root layout. */
export const NONCE_HEADER = 'x-nonce';

/**
 * The enforced policy of a page response: the site policy, the request's
 * nonce with 'strict-dynamic', and where to report.
 */
export function pagePolicy(
  nonce: string,
  options: {dev?: boolean; extra?: CspDirectives} = {},
): string {
  const perRequest: CspDirectives = {
    // next dev evaluates code with eval (React Refresh); production never does.
    'script-src': [
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      ...(options.dev ? ["'unsafe-eval'"] : []),
    ],
  };
  const policy = contentSecurityPolicy(
    siteDirectives,
    perRequest,
    options.extra ?? {},
  );
  return `${policy}; ${REPORTING}`;
}

/**
 * The enforced policy of a path: the profile photo's own, or the page policy
 * with this nonce.
 */
export function policyFor(
  pathname: string,
  nonce: string,
  options: {dev?: boolean} = {},
): string {
  return pathname === PHOTO_PATH
    ? contentSecurityPolicy(photoDirectives)
    : pagePolicy(nonce, options);
}

/** A response header as next.config.ts `headers()` takes it. */
export type Header = {key: string; value: string};

/**
 * HSTS for one year, on every subdomain, and eligible for the browsers' preload
 * list (#201): the minimum hstspreload.org accepts. Every name under
 * matabar.online must serve HTTPS only for good; see docs/apps/home.md,
 * "Security headers", before adding a subdomain or lowering this.
 */
const HSTS_MAX_AGE_SECONDS = 31_536_000;

/** The Strict-Transport-Security value. */
export const STRICT_TRANSPORT_SECURITY = `max-age=${HSTS_MAX_AGE_SECONDS}; includeSubDomains; preload`;

/**
 * The static security headers of every response, set by next.config.ts. The
 * Content-Security-Policy is not among them: it changes per request, so
 * proxy.ts sets it ({@link policyFor}).
 */
export function securityHeaders(): Header[] {
  return [
    {
      key: 'Strict-Transport-Security',
      value: STRICT_TRANSPORT_SECURITY,
    },
    {key: 'Reporting-Endpoints', value: `${REPORT_GROUP}="${CSP_REPORT_PATH}"`},
    {key: 'X-Frame-Options', value: 'DENY'},
    {key: 'X-Content-Type-Options', value: 'nosniff'},
    {key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin'},
    {
      key: 'Permissions-Policy',
      value:
        'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()',
    },
  ];
}

/**
 * The paths the headers apply to: every path except the Firebase sign-in
 * helper under /__/auth/, which is Firebase's own page proxied from
 * firebaseapp.com. It is framed by /login (/__/auth/iframe) and loads Google
 * scripts the site policy does not list, so it keeps Firebase's headers.
 * HSTS still reaches the whole host from every other page and route response
 * (the next.config.ts redirects answer before headers() applies).
 */
export const SECURITY_HEADERS_SOURCE = '/:path((?!__/auth/).*)';
