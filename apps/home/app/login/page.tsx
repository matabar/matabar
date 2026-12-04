import {matabar, safeReturnUrl} from '@workspace/auth';
import Link from 'next/link';
import {redirect} from 'next/navigation';

import {documentMetadata} from '../_components/document';
import {currentUser} from '../../lib/server';
import {LoginReason} from './reason';
import {SignIn} from './sign-in';

export const metadata = documentMetadata(
  '/login',
  'Log in',
  'Log in or register with your Google account.',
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
  if (await currentUser()) redirect(returnTo);
  const hasReturn = typeof value === 'string' && value !== '';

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
      <h1 className="mb-4 text-2xl font-bold">Log in</h1>
      <LoginReason returnTo={hasReturn ? returnTo : null} />
      <p className="mb-8">
        Use your Google account. The first sign-in creates your account; there
        is no separate registration. Signing in sets one cookie that keeps you
        signed in on matabar.online for 14 days. See the{' '}
        <Link
          href="/privacy"
          className="text-primary underline underline-offset-4"
        >
          privacy notice
        </Link>{' '}
        and the{' '}
        <Link
          href="/terms"
          className="text-primary underline underline-offset-4"
        >
          terms
        </Link>
        .
      </p>
      <SignIn returnTo={returnTo} />
    </main>
  );
}
