import {loginUrl, matabar} from '../../../lib/auth';
import {Button} from '@/components/ui/button';
import Link from 'next/link';
import {redirect} from 'next/navigation';

import {documentMetadata} from '@/app/_components/document';
import {welcomePath} from '@/lib/account';
import {currentAccountView} from '@/lib/server';
import {NameField, nameError} from './name-field';
import {PhotoSection, photoError, photoSaved} from './photo-section';

export const metadata = {
  ...documentMetadata('/account', 'Account', 'Your matabar.online account.'),
  robots: {index: false},
};

const accountUrl = `https://${matabar.domain}/account`;

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{error?: string | string[]; saved?: string | string[]}>;
}) {
  const view = await currentAccountView();
  if (view.kind === 'signed-out') redirect(loginUrl(accountUrl, matabar));
  if (view.kind === 'deleted') redirect('/?deleted=1');
  if (view.kind === 'new') redirect(welcomePath(accountUrl));
  if (view.kind === 'deleting') return <FinishDeletion />;

  const {user, profile} = view;
  const query = await searchParams;
  const error = nameError(query.error);
  const saved = error === null && query.saved === 'name';
  const photoFailure = photoError(query.error);

  return (
    <main id="main" className="mx-auto max-w-2xl px-4 py-10 leading-relaxed">
      <h1 className="mb-8 text-2xl font-bold">Account</h1>

      <section className="mb-10">
        <form method="post" action="/api/account/name" className="space-y-4">
          <NameField defaultValue={profile.displayName} error={error} />
          <Button type="submit" size="lg" className="min-h-11">
            Save
          </Button>
          <p role="status" className="text-sm">
            {saved ? 'Name saved.' : null}
          </p>
        </form>
      </section>

      <PhotoSection
        profile={profile}
        error={photoFailure}
        saved={photoFailure === null ? photoSaved(query.saved) : null}
      />

      <dl className="mb-10 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
        <dt className="opacity-70">Email</dt>
        <dd className="[overflow-wrap:anywhere]">{user.email ?? '—'}</dd>
      </dl>

      <section className="mb-10">
        <h2 className="mb-2 text-lg font-bold">Sign out</h2>
        <p className="mb-4">
          Signs you out in this browser and in every other browser where you are
          signed in. Other browsers stop showing your name and photo the next
          time they load a page.
        </p>
        <form method="post" action="/api/logout">
          <input type="hidden" name="return" value="/" />
          <Button type="submit" size="lg" className="min-h-11">
            Sign out
          </Button>
        </form>
      </section>

      <section className="rounded-lg border border-destructive p-6">
        <h2 className="mb-2 text-lg font-bold text-destructive">Danger zone</h2>
        <h3 className="mb-2 font-bold">Delete account</h3>
        <p className="mb-4">
          Erases your display name and photo first, then your sign-in record,
          which signs you out everywhere. The site erases your data at once, its
          own recovery copies expire within 7 days, and Google Cloud then
          removes it from its systems under its{' '}
          <a
            href="https://docs.cloud.google.com/security/deletion"
            className="text-primary underline underline-offset-4"
          >
            deletion terms
          </a>{' '}
          (see the{' '}
          <Link
            href="/privacy"
            className="text-primary underline underline-offset-4"
          >
            privacy notice
          </Link>
          ). This cannot be undone; signing in again later creates a new, empty
          account.
        </p>
        <form method="post" action="/api/account/delete" className="space-y-4">
          <label className="flex min-h-11 items-start gap-2">
            <input
              type="checkbox"
              name="confirm"
              value="delete"
              required
              className="mt-1"
            />
            <span>I want to delete my account.</span>
          </label>
          <Button
            type="submit"
            variant="destructive"
            size="lg"
            className="min-h-11"
          >
            Delete account
          </Button>
        </form>
      </section>
    </main>
  );
}

/**
 * A deletion that stopped part way and could not finish on this request
 * either: one button runs the remaining steps again.
 */
function FinishDeletion() {
  return (
    <main id="main" className="mx-auto max-w-2xl px-4 py-10 leading-relaxed">
      <h1 className="mb-4 text-2xl font-bold">Your account is being deleted</h1>
      <p className="mb-8">
        Your display name and photo are already erased, but the deletion could
        not finish yet. It finishes by itself the next time you open a page of
        the site in this browser (other than the docs), or now with the button
        below.
      </p>
      <form method="post" action="/api/account/delete">
        <input type="hidden" name="confirm" value="delete" />
        <Button
          type="submit"
          variant="destructive"
          size="lg"
          className="min-h-11"
        >
          Finish deleting my account
        </Button>
      </form>
    </main>
  );
}
