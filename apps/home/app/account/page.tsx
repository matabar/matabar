import {loginUrl, matabar} from '@workspace/auth';
import {Button} from '@workspace/ui/components/button';
import Link from 'next/link';
import {redirect} from 'next/navigation';

import {documentMetadata} from '../_components/document';
import {currentUser} from '../../lib/server';

export const metadata = {
  ...documentMetadata('/account', 'Account', 'Your matabar.online account.'),
  robots: {index: false},
};

export default async function AccountPage() {
  const user = await currentUser();
  if (!user) redirect(loginUrl(`https://${matabar.domain}/account`, matabar));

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
      <h1 className="mb-8 text-2xl font-bold">Account</h1>

      <dl className="mb-8 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
        <dt className="opacity-70">Name</dt>
        <dd>{user.name ?? '—'}</dd>
        <dt className="opacity-70">Email</dt>
        <dd className="[overflow-wrap:anywhere]">{user.email ?? '—'}</dd>
      </dl>

      <section className="mb-10">
        <h2 className="mb-2 text-lg font-bold">Log out</h2>
        <p className="mb-4">
          Removes the session cookie from this browser and revokes your sessions
          in other browsers: they can no longer delete the account, and they
          expire within 14 days.
        </p>
        <form method="post" action="/api/logout">
          <input type="hidden" name="return" value="/" />
          <Button type="submit" size="lg">
            Log out
          </Button>
        </form>
      </section>

      <section className="rounded-lg border border-destructive p-6">
        <h2 className="mb-2 text-lg font-bold text-destructive">Danger zone</h2>
        <h3 className="mb-2 font-bold">Delete account</h3>
        <p className="mb-4">
          Removes your account and everything the site keeps about you (see the{' '}
          <Link
            href="/privacy"
            className="text-primary underline underline-offset-4"
          >
            privacy notice
          </Link>
          ) from Identity Platform at once, and logs you out. Sessions in other
          browsers can no longer manage the account. This cannot be undone;
          signing in again later creates a new, empty account.
        </p>
        <form method="post" action="/api/account/delete" className="space-y-4">
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              name="confirm"
              value="delete"
              required
              className="mt-1"
            />
            <span>I want to delete my account.</span>
          </label>
          <Button type="submit" variant="destructive" size="lg">
            Delete account
          </Button>
        </form>
      </section>
    </main>
  );
}
