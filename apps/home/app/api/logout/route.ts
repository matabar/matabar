import {accountDeps} from '../../../lib/server';
import {signOut} from '../../../lib/account';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return signOut(request, accountDeps);
}
