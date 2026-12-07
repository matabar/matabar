import {loginUrl, matabar, safeReturnUrl} from '../../../../lib/auth';
import {Button} from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
} from '@/components/ui/card';
import {redirect} from 'next/navigation';

import {documentMetadata} from '@/app/_components/document';
import {welcomePath} from '@/lib/account';
import {suggestedDisplayName} from '@/lib/profiles';
import {currentAccountView} from '@/lib/server';
import {H1} from '@/app/_components/typography';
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
    <main id="main" className="mx-auto flex max-w-2xl flex-col gap-6 p-4">
      <H1>What should we call you?</H1>
      <Card>
        <CardHeader>
          <CardDescription>
            This is the name the site shows for you. It starts as your Google
            name; you can change it now or later on your account page.
            Continuing also keeps a copy of your Google profile photo as your
            photo, which you can remove there. Nothing is saved until you
            continue.
          </CardDescription>
        </CardHeader>
        <form
          method="post"
          action="/api/account/profile"
          className="flex flex-col gap-6"
        >
          <input type="hidden" name="return" value={returnTo} />
          <CardContent>
            <NameField
              defaultValue={suggestedDisplayName(view.user)}
              error={nameError(query.error)}
            />
          </CardContent>
          <CardFooter>
            <Button type="submit">Continue</Button>
          </CardFooter>
        </form>
      </Card>
    </main>
  );
}
