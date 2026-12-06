import {matabar, safeReturnUrl} from '../../../lib/auth';
import {Button} from '@workspace/ui/components/button';
import {redirect} from 'next/navigation';

import {documentMetadata} from '@/app/_components/document';
import {currentUser} from '@/lib/server';

export const metadata = documentMetadata(
  '/logout',
  'Sign out',
  'Sign out of matabar.online.',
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
    <main id="main" className="mx-auto max-w-2xl px-4 py-10 leading-relaxed">
      <h1 className="mb-4 text-2xl font-bold">Sign out</h1>
      <p className="mb-8">
        Signed in as {user.name ?? user.email ?? 'you'}. Signing out removes the
        session cookie from this browser and revokes your sessions in other
        browsers: they can no longer delete the account, and they expire within
        14 days.
      </p>
      <form method="post" action="/api/logout">
        <input type="hidden" name="return" value={returnTo} />
        <Button type="submit" size="lg">
          Sign out
        </Button>
      </form>
    </main>
  );
}
