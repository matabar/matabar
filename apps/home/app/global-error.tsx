'use client';

import './globals.css';

import {H1} from '@/app/_components/typography';
import {Button} from '@/components/ui/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty';

/**
 * The last resort: shown when the root layout itself throws. It replaces the
 * root layout, so it renders its own <html> and <body> and cannot use the
 * site chrome or the theme provider, so it always shows the light theme.
 */
export default function GlobalError({reset}: {reset: () => void}) {
  return (
    <html lang="en">
      <head>
        <title>Something went wrong · matabar.online</title>
        <meta name="robots" content="noindex, nofollow" />
      </head>
      <body>
        <main id="main" className="flex min-h-svh flex-1">
          <Empty>
            <EmptyHeader>
              <EmptyTitle>
                <H1>Something went wrong</H1>
              </EmptyTitle>
              <EmptyDescription>
                The site could not be shown. Trying again often works; if it
                keeps failing, come back later.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <div className="flex flex-wrap gap-2">
                <Button type="button" onClick={reset}>
                  Try again
                </Button>
                {/* A plain link: the router itself may be what failed. */}
                <Button asChild variant="outline">
                  {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- the router may be the failure */}
                  <a href="/">Home</a>
                </Button>
              </div>
            </EmptyContent>
          </Empty>
        </main>
      </body>
    </html>
  );
}
