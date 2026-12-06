import {currentHeaderAccount} from '@/lib/server';
import {SiteShell} from '@/app/_components/site-chrome';

// The shared chrome of the site pages: header, content, footer. /docs sits
// outside this group with Fumadocs' own layout.
export default async function SiteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SiteShell account={await currentHeaderAccount()}>{children}</SiteShell>
  );
}
