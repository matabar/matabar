import {accountDeps} from '../../../../lib/server';
import {renameAccount} from '../../../../lib/account';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return renameAccount(request, accountDeps);
}
