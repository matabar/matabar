import {matabar, safeReturnUrl} from '@workspace/auth';
import {Button} from '@workspace/ui/components/button';
import Link from 'next/link';
import {redirect} from 'next/navigation';

import {documentMetadata} from '../_components/document';
import {currentUser} from '../../lib/server';

export const metadata = documentMetadata(
  '/logout',
  'Log out',
  'Log out of matabar.online.',
);

/**
 * Logging out changes state, so it is a form POST (checked for the page's
 * origin by /api/logout), not something a link or image elsewhere can trigger.
 */
export default async function LogoutPage({
  searchParams,
}: {
  searchParams: Promise<{return?: string | string[]}>;
}) {
  const value = (await searchParams).return;
  const returnTo = safeReturnUrl(
    typeof value === 'string' ? value : null,
    matabar.domain,
  );
  const user = await currentUser();
  if (!user) redirect(returnTo);

  return (
    <main className="mx-auto max-w-2xl px-4 py-10 leading-relaxed">
      <p className="mb-8">
        <Link
          href="/"
          className="text-primary underline-offset-4 hover:underline"
        >
          <span aria-hidden="true">← </span>matabar.online
        </Link>
      </p>
      <h1 className="mb-4 text-2xl font-bold">Log out</h1>
      <p className="mb-8">
        Signed in as {user.name ?? user.email ?? 'you'}. Logging out removes the
        session cookie from this browser and revokes your sessions in other
        browsers: they can no longer delete the account, and they expire within
        14 days.
      </p>
      <form method="post" action="/api/logout">
        <input type="hidden" name="return" value={returnTo} />
        <Button type="submit" size="lg">
          Log out
        </Button>
      </form>
    </main>
  );
}
