import {sessionDeps} from '../../../lib/server';
import {createSession} from '../../../lib/auth/session';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return createSession(request, sessionDeps);
}
