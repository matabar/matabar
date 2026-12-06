import {loginUrl, matabar, safeReturnUrl} from '../../../../lib/auth';
import {Button} from '@/components/ui/button';
import {redirect} from 'next/navigation';

import {documentMetadata} from '@/app/_components/document';
import {welcomePath} from '@/lib/account';
import {suggestedDisplayName} from '@/lib/profiles';
import {currentAccountView} from '@/lib/server';
import {NameField, nameError} from '../name-field';

export const metadata = {
  ...documentMetadata(
    '/account/welcome',
    'Welcome',
    'Choose the name matabar.online shows for you.',
  ),
  robots: {index: false},
};

/**
 * The name step after every sign-in (/login continues here). It only reads:
 * a person with a profile goes straight on to the checked return address,
 * and a new one sees the name field, filled from Google. Nothing is stored
 * before Continue posts to /api/account/profile.
 */
export default async function WelcomePage({
  searchParams,
}: {
  searchParams: Promise<{
    return?: string | string[];
    error?: string | string[];
  }>;
}) {
  const query = await searchParams;
  const returnTo = safeReturnUrl(
    typeof query.return === 'string' ? query.return : null,
    matabar.domain,
  );
  const view = await currentAccountView();
  if (view.kind === 'signed-out')
    redirect(
      loginUrl(`https://${matabar.domain}${welcomePath(returnTo)}`, matabar),
    );
  if (view.kind === 'deleted') redirect('/?deleted=1');
  if (view.kind === 'deleting') redirect('/account');
  if (view.kind === 'profile') redirect(returnTo);

  return (
    <main id="main" className="mx-auto max-w-2xl px-4 py-10 leading-relaxed">
      <h1 className="mb-4 text-2xl font-bold">What should we call you?</h1>
      <p className="mb-8">
        This is the name the site shows for you. It starts as your Google name;
        you can change it now or later on your account page. Continuing also
        keeps a copy of your Google profile photo as your photo, which you can
        remove there. Nothing is saved until you continue.
      </p>
      <form method="post" action="/api/account/profile" className="space-y-4">
        <input type="hidden" name="return" value={returnTo} />
        <NameField
          defaultValue={suggestedDisplayName(view.user)}
          error={nameError(query.error)}
        />
        <Button type="submit" size="lg" className="min-h-11">
          Continue
        </Button>
      </form>
    </main>
  );
}
