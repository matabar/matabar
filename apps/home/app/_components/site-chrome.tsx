import Link from 'next/link';

import type {HeaderAccount} from '../../lib/account';

import {Avatar} from './avatar';
import {ThemeSwitch} from './theme-switch';

// Every control is at least 44px high (min-h-11), the comfortable touch size.
const item =
  'inline-flex min-h-11 items-center px-2 underline-offset-4 hover:underline';
const link = `${item} text-primary`;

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
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-10 focus:bg-background focus:px-3 focus:py-2"
      >
        Skip to content
      </a>
      <header className="font-mono flex flex-wrap items-center justify-between gap-x-6 px-2 text-sm">
        <Link href="/" className={`${link} font-bold`}>
          $ matabar.online
        </Link>
        <nav aria-label="Site" className="flex flex-wrap items-center gap-x-2">
          <Link href="/docs" className={link}>
            Docs
          </Link>
          <ThemeSwitch className={`${item} cursor-pointer text-primary`} />
          {account ? (
            <Link
              href="/account"
              className={`${link} max-w-[28ch] gap-2 [overflow-wrap:anywhere]`}
            >
              {account.displayName === null ? (
                'Account'
              ) : (
                <>
                  <Avatar
                    displayName={account.displayName}
                    photoVersion={account.photoVersion}
                    size={28}
                  />
                  <bdi dir="auto">{account.displayName}</bdi>
                </>
              )}
            </Link>
          ) : (
            <Link href="/login" className={link}>
              Sign in
            </Link>
          )}
        </nav>
      </header>
    </>
  );
}

/** The footer of every site page. */
export function SiteFooter() {
  return (
    <footer className="flex gap-2 px-2 text-sm opacity-70">
      <Link href="/privacy" className={item}>
        Privacy
      </Link>
      <Link href="/terms" className={item}>
        Terms
      </Link>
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
    <div className="flex min-h-svh flex-col py-2">
      <SiteHeader account={account} />
      <div className="flex flex-1 flex-col">{children}</div>
      <SiteFooter />
    </div>
  );
}
