import {currentUser} from '@/lib/server';
import {SiteFooter, SiteHeader} from '@/app/_components/site-chrome';

// The shared chrome of the site pages: header, content, footer. /docs sits
// outside this group with Fumadocs' own layout.
export default async function SiteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-svh flex-col py-2">
      <SiteHeader user={await currentUser()} />
      <div className="flex flex-1 flex-col">{children}</div>
      <SiteFooter />
    </div>
  );
}
