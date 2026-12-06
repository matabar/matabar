import {accountDeps} from '../../../lib/server';
import {signIn} from '../../../lib/account';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return signIn(request, accountDeps);
}
