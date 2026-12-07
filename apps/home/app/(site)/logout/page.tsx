import {matabar, safeReturnUrl} from '../../../lib/auth';
import {Button} from '@/components/ui/button';
import {
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {redirect} from 'next/navigation';

import {documentMetadata} from '@/app/_components/document';
import {currentHeaderAccount} from '@/lib/server';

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
  if (!(await currentHeaderAccount())) redirect(returnTo);

  return (
    <main id="main" className="mx-auto w-full max-w-2xl p-4">
      <Card>
        <CardHeader>
          <CardTitle>
            <h1 className="scroll-m-20 text-center text-4xl font-extrabold tracking-tight text-balance">
              Sign out
            </h1>
          </CardTitle>
          <CardDescription>
            Signing out ends your session in this browser and in every other
            browser where you are signed in. Other browsers stop showing your
            name the next time they load a page.
          </CardDescription>
        </CardHeader>
        <CardFooter>
          <form method="post" action="/api/logout">
            <input type="hidden" name="return" value={returnTo} />
            <Button type="submit" size="lg">
              Sign out
            </Button>
          </form>
        </CardFooter>
      </Card>
    </main>
  );
}
