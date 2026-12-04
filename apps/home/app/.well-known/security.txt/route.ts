import {securityTxt} from '../../../lib/security-txt';

// Rendered once at build time; see lib/security-txt.ts for the expiry.
export const dynamic = 'force-static';

export function GET(): Response {
  return new Response(securityTxt(new Date()), {
    headers: {'content-type': 'text/plain; charset=utf-8'},
  });
}
