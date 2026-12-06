import {accountDeps} from '../../../../lib/server';
import {servePhoto} from '../../../../lib/account';

export const dynamic = 'force-dynamic';

export function GET(request: Request): Promise<Response> {
  return servePhoto(request, accountDeps);
}
