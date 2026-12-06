import {accountDeps} from '../../../../lib/server';
import {servePhoto, uploadAccountPhoto} from '../../../../lib/account';

export const dynamic = 'force-dynamic';

export function GET(request: Request): Promise<Response> {
  return servePhoto(request, accountDeps);
}

export function POST(request: Request): Promise<Response> {
  return uploadAccountPhoto(request, accountDeps);
}
