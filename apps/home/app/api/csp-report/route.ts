import {receiveCspReport} from '../../../lib/csp-report';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return receiveCspReport(request);
}
