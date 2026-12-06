import {sessionDeps} from '../../../lib/server';
import {me} from '../../../lib/auth/session';

export const dynamic = 'force-dynamic';

export function GET(request: Request): Promise<Response> {
  return me(request, sessionDeps);
}
