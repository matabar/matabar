// Receives the browser's Content Security Policy violation reports (#194) and
// logs a short, fixed-shape summary of each: the directive, the blocked origin
// (or keyword such as "inline"), the page path and the disposition, which is
// "enforce" for an enforced policy and "report" otherwise. Nothing else from
// the report is logged: no query strings, no full URLs, no script samples, so
// a report cannot put a token or personal data in the logs. Independent of
// Next.js; app/api/csp-report/route.ts calls it.

/** Reports larger than this are dropped unread. */
export const MAX_REPORT_BYTES = 16_384;

/** At most this many reports of one request are logged. */
export const MAX_REPORTS_PER_REQUEST = 10;

/** The logged summary of one violation. */
export type CspViolation = {
  directive: string;
  blocked: string;
  page: string;
  disposition: 'report' | 'enforce';
};

export type CspReportDeps = {
  log?: (entry: string) => void;
};

/** The directive, or "other" when it is not a plain directive name. */
function directiveName(value: unknown): string {
  if (typeof value !== 'string') return 'other';
  const name = value.split(' ')[0] ?? '';
  return /^[a-z-]{1,40}$/.test(name) ? name : 'other';
}

/** The origin of a URL, a CSP keyword such as "inline", or "other". */
function blockedSource(value: unknown): string {
  if (typeof value !== 'string' || value === '') return 'other';
  if (/^[a-z-]{1,20}$/.test(value)) return value;
  try {
    const url = new URL(value);
    return url.origin === 'null' ? `${url.protocol}` : url.origin;
  } catch {
    return 'other';
  }
}

/** The path of the page the violation happened on, without its query. */
function pagePath(value: unknown): string {
  if (typeof value !== 'string') return 'other';
  try {
    const path = new URL(value).pathname;
    return path.length <= 200 ? path : 'other';
  } catch {
    return 'other';
  }
}

/** Reads both report formats: report-uri and the Reporting API. */
export function parseCspReports(body: unknown): CspViolation[] {
  const violations: CspViolation[] = [];
  const add = (
    directive: unknown,
    blocked: unknown,
    page: unknown,
    disposition: unknown,
  ) =>
    violations.push({
      directive: directiveName(directive),
      blocked: blockedSource(blocked),
      page: pagePath(page),
      disposition: disposition === 'enforce' ? 'enforce' : 'report',
    });

  if (Array.isArray(body)) {
    // application/reports+json: [{ type, url, body: { ... } }]
    for (const report of body) {
      if (
        report?.type !== 'csp-violation' ||
        !report.body ||
        typeof report.body !== 'object'
      )
        continue;
      const r = report.body as Record<string, unknown>;
      add(
        r.effectiveDirective,
        r.blockedURL,
        r.documentURL ?? report.url,
        r.disposition,
      );
    }
  } else if (body && typeof body === 'object' && 'csp-report' in body) {
    // application/csp-report: { "csp-report": { ... } }
    const r = (body as {'csp-report': Record<string, unknown>})['csp-report'];
    if (r && typeof r === 'object') {
      add(
        r['effective-directive'] ?? r['violated-directive'],
        r['blocked-uri'],
        r['document-uri'],
        r.disposition,
      );
    }
  }
  return violations.slice(0, MAX_REPORTS_PER_REQUEST);
}

/**
 * The body as text, or undefined once it grows past `limit` bytes or the
 * upload fails.
 */
async function readCapped(
  request: Request,
  limit: number,
): Promise<string | undefined> {
  if (Number(request.headers.get('content-length') ?? '0') > limit) return;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        return;
      }
      chunks.push(value);
    }
  } catch {
    // The client went away mid-upload: nothing to log.
    return;
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/** JSON.parse, or undefined for anything that is not JSON. */
function parseJson(text: string | undefined): unknown {
  if (text === undefined) return;
  try {
    return JSON.parse(text);
  } catch {
    return;
  }
}

/**
 * POST /api/csp-report: logs each violation as one JSON line and answers 204,
 * also for a malformed or oversized body (a browser does nothing with the
 * answer, and an error would only invite retries).
 */
export async function receiveCspReport(
  request: Request,
  deps: CspReportDeps = {},
): Promise<Response> {
  const log = deps.log ?? console.warn;
  const body = parseJson(await readCapped(request, MAX_REPORT_BYTES));
  for (const violation of parseCspReports(body)) {
    log(JSON.stringify({message: 'csp-violation', ...violation}));
  }
  return new Response(null, {status: 204});
}
