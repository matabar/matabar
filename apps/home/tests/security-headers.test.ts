import {describe, expect, test} from 'bun:test';

import {
  MAX_REPORT_BYTES,
  MAX_REPORTS_PER_REQUEST,
  parseCspReports,
  receiveCspReport,
} from '../lib/csp-report';
import {
  contentSecurityPolicy,
  CSP_REPORT_PATH,
  HSTS_MAX_AGE_SECONDS,
  LOGIN_PATH,
  loginDirectives,
  PHOTO_PATH,
  photoHeaders,
  reportOnlyPolicy,
  SECURITY_HEADERS_SOURCE,
  securityHeaders,
  siteDirectives,
} from '../lib/security-headers';
import {SECURITY_CONTACT, securityTxt} from '../lib/security-txt';

const header = (key: string, dev = false) =>
  securityHeaders({dev}).find(h => h.key === key)?.value ?? '';

/** The sources of one directive of a serialised policy. */
const sources = (policy: string, name: string) =>
  policy
    .split('; ')
    .map(d => d.split(' '))
    .find(([n]) => n === name)
    ?.slice(1) ?? [];

describe('security headers', () => {
  test('framing is enforced, the rest of the CSP only reported', () => {
    expect(
      sources(header('Content-Security-Policy'), 'frame-ancestors'),
    ).toEqual(["'none'"]);
    expect(header('X-Frame-Options')).toBe('DENY');
    const reportOnly = header('Content-Security-Policy-Report-Only');
    expect(sources(reportOnly, 'default-src')).toEqual(["'self'"]);
    expect(sources(reportOnly, 'report-uri')).toEqual([CSP_REPORT_PATH]);
    // Ignored in report-only mode, with a console error on every page.
    expect(reportOnly).not.toContain('frame-ancestors');
    expect(header('Reporting-Endpoints')).toBe(`csp="${CSP_REPORT_PATH}"`);
  });

  test('the policy allows the Firebase sign-in and nothing else outside the site', () => {
    const policy = reportOnlyPolicy();
    expect(sources(policy, 'script-src')).toContain('https://apis.google.com');
    expect(sources(policy, 'connect-src')).toEqual([
      "'self'",
      'https://identitytoolkit.googleapis.com',
      'https://securetoken.googleapis.com',
    ]);
    expect(sources(policy, 'frame-src')).toEqual(["'self'"]);
    expect(sources(policy, 'script-src')).not.toContain("'unsafe-eval'");
    expect(policy).not.toMatch(/(^| )\*( |;|$)|https:( |;|$)/);
  });

  test('only /login adds App Check and reCAPTCHA, each under its narrowest path', () => {
    expect(LOGIN_PATH).toBe('/login');
    const site = reportOnlyPolicy();
    expect(site).not.toContain('recaptcha');
    expect(site).not.toContain('firebaseappcheck');
    const login = reportOnlyPolicy({extra: loginDirectives});
    expect(sources(login, 'script-src')).toEqual([
      ...sources(site, 'script-src'),
      'https://www.google.com/recaptcha/',
      'https://www.gstatic.com/recaptcha/',
    ]);
    expect(sources(login, 'frame-src')).toEqual([
      "'self'",
      'https://www.google.com/recaptcha/',
      'https://recaptcha.google.com/recaptcha/',
    ]);
    expect(sources(login, 'connect-src')).toEqual([
      ...sources(site, 'connect-src'),
      'https://www.google.com/recaptcha/',
      'https://content-firebaseappcheck.googleapis.com',
    ]);
    expect(login).not.toMatch(/(^| )\*( |;|$)|https:( |;|$)/);
  });

  test('images come only from the site and data: addresses, never blob:', () => {
    // The photo cropper draws on a canvas and makes no blob: address (#309).
    for (const policy of [
      reportOnlyPolicy(),
      reportOnlyPolicy({dev: true}),
      contentSecurityPolicy(siteDirectives),
    ]) {
      expect(sources(policy, 'img-src')).toEqual(["'self'", 'data:']);
      expect(policy).not.toContain('blob:');
    }
  });

  test('eval is reported as allowed only under next dev', () => {
    expect(sources(reportOnlyPolicy({dev: true}), 'script-src')).toContain(
      "'unsafe-eval'",
    );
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

  test('HSTS max-age is one week', () => {
    expect(header('Strict-Transport-Security')).toBe('max-age=604800');
  });

  test('HSTS, Referrer-Policy, Permissions-Policy and nosniff are set', () => {
    expect(header('Strict-Transport-Security')).toBe(
      `max-age=${HSTS_MAX_AGE_SECONDS}`,
    );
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
    expect(photoHeaders()).toEqual([
      {
        key: 'Content-Security-Policy',
        value: "default-src 'none'; frame-ancestors 'none'",
      },
    ]);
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
