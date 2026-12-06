import {sessionDeps} from '../../../../lib/server';
import {deleteAccount} from '../../../../lib/auth/session';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return deleteAccount(request, sessionDeps);
}
