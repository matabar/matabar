import {matabar, safeReturnUrl} from '../../../lib/auth';
import Link from 'next/link';
import {Button} from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {redirect} from 'next/navigation';

import {documentMetadata} from '@/app/_components/document';
import {signedInDestination, welcomePath} from '@/lib/account';
import {currentAccountView} from '@/lib/server';
import {LoginReason} from './reason';
import {SignIn} from './sign-in';

export const metadata = documentMetadata(
  '/login',
  'Sign in',
  'Sign in with your Google account.',
);

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{return?: string | string[]}>;
}) {
  const value = (await searchParams).return;
  const returnTo = safeReturnUrl(
    typeof value === 'string' ? value : null,
    matabar.domain,
  );
  const destination = signedInDestination(await currentAccountView(), returnTo);
  if (destination !== null) redirect(destination);
  const hasReturn = typeof value === 'string' && value !== '';

  return (
    <main id="main" className="mx-auto w-full max-w-2xl p-4">
      <Card>
        <CardHeader>
          <CardTitle>
            <h1 className="scroll-m-20 text-center text-4xl font-extrabold tracking-tight text-balance">
              Sign in
            </h1>
          </CardTitle>
          <CardDescription>
            Use your Google account. The first sign-in creates your account;
            there is no separate registration. Signing in sets one cookie that
            keeps you signed in on matabar.online for 14 days.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <LoginReason returnTo={hasReturn ? returnTo : null} />
          <SignIn returnTo={welcomePath(returnTo)} />
        </CardContent>
        <CardFooter className="gap-2">
          <Button variant="link" asChild>
            <Link href="/privacy">Privacy notice</Link>
          </Button>
          <Button variant="link" asChild>
            <Link href="/terms">Terms</Link>
          </Button>
        </CardFooter>
      </Card>
    </main>
  );
}
