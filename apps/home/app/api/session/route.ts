import {sessionDeps} from '../../../lib/server';
import {createSession} from '../../../lib/session';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return createSession(request, sessionDeps);
}
