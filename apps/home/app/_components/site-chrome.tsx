import Link from 'next/link';

import {Button} from '@/components/ui/button';
import type {HeaderAccount} from '../../lib/account';

import {Avatar} from './avatar';
import {ThemeSwitch} from './theme-switch';

/**
 * The header of every site page: skip link, the home mark, and one
 * navigation with the docs, the theme switch and the account state: the
 * profile photo (or initials) and display name linked to the account page
 * ("Account" before the welcome step sets one), or "Sign in". A name shows in
 * its own direction (`dir="auto"`), so a Hebrew name reads right to left. The
 * docs at /docs have their own header (Fumadocs) with the same links.
 */
export function SiteHeader({account}: {account: HeaderAccount | null}) {
  return (
    <>
      <Button
        asChild
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10"
      >
        <a href="#main">Skip to content</a>
      </Button>
      <header className="flex flex-wrap items-center justify-between gap-2 p-2">
        <Button asChild variant="ghost">
          <Link href="/">$ matabar.online</Link>
        </Button>
        <nav aria-label="Site" className="flex flex-wrap items-center gap-2">
          <Button asChild variant="ghost">
            <Link href="/docs">Docs</Link>
          </Button>
          <ThemeSwitch />
          {account ? (
            <Button asChild variant="ghost">
              <Link href="/account">
                {account.displayName === null ? (
                  'Account'
                ) : (
                  <>
                    <Avatar
                      displayName={account.displayName}
                      photoVersion={account.photoVersion}
                    />
                    <bdi dir="auto">{account.displayName}</bdi>
                  </>
                )}
              </Link>
            </Button>
          ) : (
            <Button asChild variant="ghost">
              <Link href="/login">Sign in</Link>
            </Button>
          )}
        </nav>
      </header>
    </>
  );
}

/** The footer of every site page. */
export function SiteFooter() {
  return (
    <footer className="flex gap-2 p-2">
      <Button asChild variant="link">
        <Link href="/privacy">Privacy</Link>
      </Button>
      <Button asChild variant="link">
        <Link href="/terms">Terms</Link>
      </Button>
    </footer>
  );
}

/** The page frame: header, content, footer. Shared by the (site) layout and the 404 page. */
export function SiteShell({
  account,
  children,
}: {
  account: HeaderAccount | null;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-svh flex-col">
      <SiteHeader account={account} />
      <div className="flex flex-1 flex-col">{children}</div>
      <SiteFooter />
    </div>
  );
}
