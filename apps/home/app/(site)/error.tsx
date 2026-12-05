'use client';

import {Button} from '@workspace/ui/components/button';

import {StatusPage} from '@/app/_components/status-page';

/**
 * Shown when a site page throws while rendering. It sits inside the (site)
 * layout, so the header and footer stay. `reset` renders the segment again.
 */
export default function SiteError({reset}: {reset: () => void}) {
  return (
    <>
      <meta name="robots" content="noindex, nofollow" />
      <StatusPage
        command="exit 1"
        title="Something went wrong"
        actions={
          <Button type="button" onClick={reset} className="my-1">
            Try again
          </Button>
        }
      >
        The page could not be shown. Trying again often works; if it keeps
        failing, come back later.
      </StatusPage>
    </>
  );
}
