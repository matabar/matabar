import {accountDeps} from '../../../../../lib/server';
import {switchToGooglePhoto} from '../../../../../lib/account';

export const dynamic = 'force-dynamic';

export function POST(request: Request): Promise<Response> {
  return switchToGooglePhoto(request, accountDeps);
}
