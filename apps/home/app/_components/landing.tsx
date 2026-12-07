import Link from 'next/link';

import {H1, Lead} from '@/app/_components/typography';
import {Alert, AlertDescription} from '@/components/ui/alert';
import {Button} from '@/components/ui/button';
import {siteDescription} from '../../lib/site';

/** The landing page content; `signedIn` as the header sees the visitor. */
export function Landing({
  signedIn,
  deleted = false,
}: {
  signedIn: boolean;
  deleted?: boolean;
}) {
  return (
    <main
      id="main"
      className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center gap-4 p-4"
    >
      <H1>matabar.online</H1>
      <Lead>{siteDescription}</Lead>
      <Button asChild>
        <Link href="/docs">Read the docs</Link>
      </Button>
      {deleted && !signedIn ? (
        <Alert role="status">
          <AlertDescription>Your account has been deleted.</AlertDescription>
        </Alert>
      ) : null}
    </main>
  );
}
