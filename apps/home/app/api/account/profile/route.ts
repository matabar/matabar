import {accountDeps} from '../../../../lib/server';
import {saveWelcome} from '../../../../lib/account';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return saveWelcome(request, accountDeps);
}
