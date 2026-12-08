// The security headers of every page and route response of the site (#194),
// set by next.config.ts; its own redirects answer without them. Independent of
// Next.js, so the tests import it directly.
//
// The Content Security Policy is report-only for now: browsers send what it
// would block to /api/csp-report (lib/csp-report.ts) and block nothing. Only
// the framing rules, which report-only mode ignores, are enforced, through a
// small separate policy and X-Frame-Options. See docs/apps/home.md, "Security
// headers".

/** A CSP directive name and its source list. */
export type CspDirectives = Readonly<Record<string, readonly string[]>>;

/** Where browsers post CSP violation reports (a route of this app). */
export const CSP_REPORT_PATH = '/api/csp-report';

/** The Reporting API endpoint name that `report-to` refers to. */
const REPORT_GROUP = 'csp';

/**
 * The policy the site is meant to enforce. Sources outside 'self' are the ones
 * the Firebase sign-in on /login needs: the SDK loads Google's iframe library
 * from apis.google.com, calls the Identity Toolkit and Secure Token APIs, and
 * frames its helper at /__/auth/iframe on our own domain (frame-src 'self').
 * App Check with reCAPTCHA Enterprise (#379) adds the reCAPTCHA scripts, frames
 * and calls, under the `/recaptcha/` paths Google's reCAPTCHA FAQ names, and
 * the App Check token exchange. They are in every page's policy, not only
 * /login's: links into /login are client-side navigations, after which the
 * document keeps the policy of the page it was loaded as.
 * 'unsafe-inline' for scripts is needed by Next.js's inline bootstrap scripts
 * on prerendered pages, which cannot carry a per-request nonce. Framing rules
 * live only in `enforcedDirectives`: browsers ignore frame-ancestors in a
 * report-only policy and log a console error for it on every page. Enforcing
 * (#200) sends these together with `enforcedDirectives`.
 */
export const siteDirectives: CspDirectives = {
  'default-src': ["'self'"],
  'script-src': [
    "'self'",
    "'unsafe-inline'",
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
};

/**
 * The enforced policy: only rules that cannot break a page of this site.
 * frame-ancestors stops clickjacking (it has no effect in report-only mode).
 */
export const enforcedDirectives: CspDirectives = {
  'frame-ancestors': ["'none'"],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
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
 * directive (a future section such as /docs adds what it needs without copying
 * the rest).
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

/** The report-only policy: the site policy plus where to report. */
export function reportOnlyPolicy(
  options: {dev?: boolean; extra?: CspDirectives} = {},
): string {
  // next dev evaluates code with eval (React Refresh); production never does.
  const dev: CspDirectives = options.dev
    ? {'script-src': ["'unsafe-eval'"]}
    : {};
  const policy = contentSecurityPolicy(
    siteDirectives,
    dev,
    options.extra ?? {},
  );
  return `${policy}; report-uri ${CSP_REPORT_PATH}; report-to ${REPORT_GROUP}`;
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

/** Every security header of a page response. */
export function securityHeaders(
  options: {dev?: boolean; extra?: CspDirectives} = {},
): Header[] {
  return [
    {
      key: 'Strict-Transport-Security',
      value: STRICT_TRANSPORT_SECURITY,
    },
    {
      key: 'Content-Security-Policy',
      value: contentSecurityPolicy(enforcedDirectives),
    },
    {
      key: 'Content-Security-Policy-Report-Only',
      value: reportOnlyPolicy(options),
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

/**
 * The headers that replace the general ones on {@link PHOTO_PATH}: its
 * enforced policy. Next.js applies config headers over a route's own, so the
 * route cannot set it alone; a later `headers` entry replaces the general one.
 */
export const photoHeaders = (): Header[] => [
  {
    key: 'Content-Security-Policy',
    value: contentSecurityPolicy(photoDirectives),
  },
];
