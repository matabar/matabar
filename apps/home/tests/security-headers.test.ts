import {describe, expect, test} from 'bun:test';
import {NextRequest} from 'next/server';

import {
  MAX_REPORT_BYTES,
  MAX_REPORTS_PER_REQUEST,
  parseCspReports,
  receiveCspReport,
} from '../lib/csp-report';
import {config as proxyConfig, proxy} from '../proxy';
import {
  contentSecurityPolicy,
  createNonce,
  CSP_REPORT_PATH,
  NONCE_HEADER,
  pagePolicy,
  PHOTO_PATH,
  policyFor,
  SECURITY_HEADERS_SOURCE,
  securityHeaders,
  siteDirectives,
  STRICT_TRANSPORT_SECURITY,
} from '../lib/security-headers';
import {SECURITY_CONTACT, securityTxt} from '../lib/security-txt';

const header = (key: string) =>
  securityHeaders().find(h => h.key === key)?.value ?? '';

const NONCE = 'bm9uY2Utbm9uY2Utbm9uY2U=';

/** The sources of one directive of a serialised policy. */
const sources = (policy: string, name: string) =>
  policy
    .split('; ')
    .map(d => d.split(' '))
    .find(([n]) => n === name)
    ?.slice(1) ?? [];

describe('security headers', () => {
  test('the whole policy is enforced and reported, with framing denied', () => {
    const policy = pagePolicy(NONCE);
    expect(sources(policy, 'default-src')).toEqual(["'self'"]);
    expect(sources(policy, 'frame-ancestors')).toEqual(["'none'"]);
    expect(sources(policy, 'object-src')).toEqual(["'none'"]);
    expect(sources(policy, 'base-uri')).toEqual(["'self'"]);
    expect(sources(policy, 'report-uri')).toEqual([CSP_REPORT_PATH]);
    expect(sources(policy, 'report-to')).toEqual(['csp']);
    expect(header('X-Frame-Options')).toBe('DENY');
    expect(header('Reporting-Endpoints')).toBe(`csp="${CSP_REPORT_PATH}"`);
    // The policy changes per request, so proxy.ts sets it, never the config.
    for (const {key} of securityHeaders())
      expect(key.toLowerCase()).not.toContain('content-security-policy');
  });

  test('scripts need the nonce: no unsafe-inline, no unsafe-eval', () => {
    const scripts = sources(pagePolicy(NONCE), 'script-src');
    expect(scripts).toContain(`'nonce-${NONCE}'`);
    expect(scripts).toContain("'strict-dynamic'");
    expect(scripts).not.toContain("'unsafe-inline'");
    expect(scripts).not.toContain("'unsafe-eval'");
  });

  test('the policy allows the Firebase sign-in with App Check and nothing else outside the site', () => {
    const policy = pagePolicy(NONCE);
    expect(sources(policy, 'script-src')).toEqual([
      "'self'",
      'https://apis.google.com',
      'https://www.google.com/recaptcha/',
      'https://www.gstatic.com/recaptcha/',
      `'nonce-${NONCE}'`,
      "'strict-dynamic'",
    ]);
    expect(sources(policy, 'connect-src')).toEqual([
      "'self'",
      'https://identitytoolkit.googleapis.com',
      'https://securetoken.googleapis.com',
      'https://www.google.com/recaptcha/',
      'https://content-firebaseappcheck.googleapis.com',
    ]);
    expect(sources(policy, 'frame-src')).toEqual([
      "'self'",
      'https://www.google.com/recaptcha/',
      'https://recaptcha.google.com/recaptcha/',
    ]);
    expect(policy).not.toMatch(/(^| )\*( |;|$)|https:( |;|$)/);
  });

  test('images come only from the site and data: addresses, never blob:', () => {
    // The photo cropper draws on a canvas and makes no blob: address (#309).
    for (const policy of [
      pagePolicy(NONCE),
      pagePolicy(NONCE, {dev: true}),
      contentSecurityPolicy(siteDirectives),
    ]) {
      expect(sources(policy, 'img-src')).toEqual(["'self'", 'data:']);
      expect(policy).not.toContain('blob:');
    }
  });

  test('eval is allowed only under next dev', () => {
    expect(sources(pagePolicy(NONCE, {dev: true}), 'script-src')).toContain(
      "'unsafe-eval'",
    );
  });

  test('a nonce is 128 random bits in base64, fresh every time', () => {
    const nonces = new Set(Array.from({length: 100}, createNonce));
    expect(nonces.size).toBe(100);
    for (const nonce of nonces) {
      expect(nonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
      expect(atob(nonce).length).toBe(16);
    }
  });

  test('a section adds sources without repeating the rest', () => {
    const policy = contentSecurityPolicy(siteDirectives, {
      'img-src': ['https://img.example', "'self'"],
      'worker-src': ["'self'"],
    });
    expect(sources(policy, 'img-src')).toEqual([
      "'self'",
      'data:',
      'https://img.example',
    ]);
    expect(sources(policy, 'worker-src')).toEqual(["'self'"]);
    expect(sources(policy, 'default-src')).toEqual(["'self'"]);
  });

  test('HSTS meets the preload list: one year, subdomains and preload', () => {
    expect(header('Strict-Transport-Security')).toBe(
      'max-age=31536000; includeSubDomains; preload',
    );
  });

  test('HSTS, Referrer-Policy, Permissions-Policy and nosniff are set', () => {
    expect(header('Strict-Transport-Security')).toBe(STRICT_TRANSPORT_SECURITY);
    expect(header('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(header('Permissions-Policy')).toContain('camera=()');
    expect(header('X-Content-Type-Options')).toBe('nosniff');
  });

  test('every path but the Firebase helper gets the headers', () => {
    // The same conversion Next.js applies to a `source` with a custom regex.
    const pattern = SECURITY_HEADERS_SOURCE.replace(/^\/:path\((.*)\)$/, '$1');
    const matches = (path: string) => new RegExp(`^/${pattern}$`).test(path);
    for (const path of [
      '/',
      '/login',
      '/api/session',
      '/.well-known/security.txt',
    ])
      expect(matches(path)).toBe(true);
    for (const path of ['/__/auth/iframe', '/__/auth/handler'])
      expect(matches(path)).toBe(false);
  });

  test('the profile photo enforces default-src none and keeps framing denied', () => {
    expect(PHOTO_PATH).toBe('/api/account/photo');
    expect(policyFor(PHOTO_PATH, NONCE)).toBe(
      "default-src 'none'; frame-ancestors 'none'",
    );
    expect(policyFor('/api/account/photo/google', NONCE)).toBe(
      pagePolicy(NONCE),
    );
  });
});

describe('proxy', () => {
  const run = (path: string, headers: Record<string, string> = {}) =>
    proxy(new NextRequest(`https://matabar.online${path}`, {headers}));

  /** The request headers the proxy hands to the page's rendering. */
  const forwarded = (response: Response, name: string) =>
    response.headers.get(`x-middleware-request-${name}`);

  test('a page gets the enforced policy with a fresh nonce, also for rendering', () => {
    const first = run('/login');
    const policy = first.headers.get('content-security-policy') ?? '';
    const nonce = policy.match(/'nonce-([^']+)'/)?.[1] ?? '';
    expect(policy).toBe(pagePolicy(nonce));
    expect(forwarded(first, 'content-security-policy')).toBe(policy);
    expect(forwarded(first, NONCE_HEADER)).toBe(nonce);
    expect(run('/login').headers.get('content-security-policy')).not.toBe(
      policy,
    );
  });

  test("a visitor's own nonce or policy header is replaced", () => {
    const response = run('/', {
      [NONCE_HEADER]: 'chosen',
      'content-security-policy': "script-src 'nonce-chosen'",
    });
    expect(forwarded(response, NONCE_HEADER)).not.toBe('chosen');
    expect(forwarded(response, 'content-security-policy')).not.toContain(
      'chosen',
    );
  });

  test('the profile photo gets its own policy', () => {
    expect(run(PHOTO_PATH).headers.get('content-security-policy')).toBe(
      "default-src 'none'; frame-ancestors 'none'",
    );
  });

  test('it skips only the static files and the Firebase helper', () => {
    const [source] = proxyConfig.matcher;
    const pattern = new RegExp(`^${source}$`);
    for (const path of ['/', '/login', '/docs/x', '/api/session', PHOTO_PATH])
      expect(pattern.test(path)).toBe(true);
    for (const path of ['/_next/static/chunks/a.js', '/__/auth/iframe'])
      expect(pattern.test(path)).toBe(false);
  });
});

describe('CSP reports', () => {
  test('both report formats are reduced to directive, origin and path', () => {
    expect(
      parseCspReports({
        'csp-report': {
          'document-uri': 'https://matabar.online/login?return=secret',
          'blocked-uri': 'https://cdn.example/x.js?token=secret',
          'effective-directive': 'script-src-elem',
          'script-sample': 'secret',
        },
      }),
    ).toEqual([
      {
        directive: 'script-src-elem',
        blocked: 'https://cdn.example',
        page: '/login',
        disposition: 'report',
      },
    ]);
    expect(
      parseCspReports([
        {
          type: 'csp-violation',
          url: 'https://matabar.online/',
          body: {
            effectiveDirective: 'style-src-attr',
            blockedURL: 'inline',
            documentURL: 'https://matabar.online/privacy#x',
            disposition: 'enforce',
          },
        },
        {type: 'deprecation', body: {}},
      ]),
    ).toEqual([
      {
        directive: 'style-src-attr',
        blocked: 'inline',
        page: '/privacy',
        disposition: 'enforce',
      },
    ]);
  });

  test('odd values are logged as "other", never verbatim', () => {
    const [v] = parseCspReports({
      'csp-report': {
        'document-uri': 'not a url',
        'blocked-uri': 'javascript:alert("a b")',
        'effective-directive': 'script-src\n{"fake":1}',
      },
    });
    expect(v).toEqual({
      directive: 'other',
      blocked: 'javascript:',
      page: 'other',
      disposition: 'report',
    });
    expect(parseCspReports('x')).toEqual([]);
    expect(parseCspReports(null)).toEqual([]);
  });

  test('at most a fixed number of reports per request', () => {
    const report = {
      type: 'csp-violation',
      body: {effectiveDirective: 'img-src', blockedURL: 'data:'},
    };
    expect(parseCspReports(Array(50).fill(report)).length).toBe(
      MAX_REPORTS_PER_REQUEST,
    );
  });

  test('the endpoint logs one line per report and answers 204', async () => {
    const lines: string[] = [];
    const response = await receiveCspReport(
      new Request('https://matabar.online/api/csp-report', {
        method: 'POST',
        headers: {'content-type': 'application/csp-report'},
        body: JSON.stringify({
          'csp-report': {
            'document-uri': 'https://matabar.online/',
            'blocked-uri': 'eval',
            'effective-directive': 'script-src',
          },
        }),
      }),
      {log: line => lines.push(line)},
    );
    expect(response.status).toBe(204);
    expect(lines.map(l => JSON.parse(l))).toEqual([
      {
        message: 'csp-violation',
        directive: 'script-src',
        blocked: 'eval',
        page: '/',
        disposition: 'report',
      },
    ]);
  });

  test('an oversized or malformed body is dropped with a 204', async () => {
    const lines: string[] = [];
    const post = (body: string) =>
      receiveCspReport(
        new Request('https://matabar.online/api/csp-report', {
          method: 'POST',
          body,
        }),
        {log: line => lines.push(line)},
      );
    const big = JSON.stringify({
      'csp-report': {
        'effective-directive': 'img-src',
        'blocked-uri': 'data:',
        pad: 'x'.repeat(MAX_REPORT_BYTES),
      },
    });
    expect((await post(big)).status).toBe(204);
    expect((await post('{not json')).status).toBe(204);
    expect((await post('[{"type":"csp-violation","body":null}]')).status).toBe(
      204,
    );
    const broken = new ReadableStream({
      pull(controller) {
        controller.error(new Error('connection reset'));
      },
    });
    expect(
      (
        await receiveCspReport(
          new Request('https://matabar.online/api/csp-report', {
            method: 'POST',
            body: broken,
          }),
          {log: line => lines.push(line)},
        )
      ).status,
    ).toBe(204);
    expect(lines).toEqual([]);
  });
});

describe('security.txt', () => {
  test('names the contact and expires within a year', () => {
    const now = new Date('2026-12-04T15:00:00Z');
    const text = securityTxt(now);
    expect(text).toContain(`Contact: ${SECURITY_CONTACT}\n`);
    expect(text).toContain('Expires: 2027-06-02T00:00:00Z\n');
    expect(text).toContain(
      'Canonical: https://matabar.online/.well-known/security.txt\n',
    );
    expect(text).not.toMatch(/mailto:|@[a-z0-9-]+\.[a-z]/i);
    const expires = new Date(text.match(/Expires: (\S+)/)?.[1] ?? '');
    expect(expires.getTime() - now.getTime()).toBeLessThan(
      365 * 24 * 60 * 60 * 1000,
    );
  });
});
