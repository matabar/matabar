import {accountDeps} from '../../../../../lib/server';
import {removeAccountPhoto} from '../../../../../lib/account';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return removeAccountPhoto(request, accountDeps);
}
