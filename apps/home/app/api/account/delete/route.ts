import {accountDeps} from '../../../../lib/server';
import {deleteAccount} from '../../../../lib/account';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return deleteAccount(request, accountDeps);
}
