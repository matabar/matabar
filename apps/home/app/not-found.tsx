import type {Metadata} from 'next';

import {SiteShell} from '@/app/_components/site-chrome';
import {StatusPage} from '@/app/_components/status-page';
import {currentHeaderAccount} from '@/lib/server';

export const metadata: Metadata = {
  title: 'Not found · matabar.online',
  robots: {index: false, follow: false},
};

/**
 * The 404 page for every unknown address (the status stays 404). It sits
 * outside the (site) group, so it adds the shared chrome itself. Next.js gives
 * a not-found page no access to the address, so the prompt line is generic.
 */
export default async function NotFound() {
  return (
    <SiteShell account={await currentHeaderAccount()}>
      <StatusPage command="cd /this-page" title="No such page">
        This address does not exist on matabar.online. It may be mistyped, or
        the page may have moved.
      </StatusPage>
    </SiteShell>
  );
}
