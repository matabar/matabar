import type {Metadata} from 'next';
import Link from 'next/link';

import {Document, documentMetadata} from '@/app/_components/document';

export const metadata: Metadata = documentMetadata(
  '/privacy',
  'Privacy',
  'What matabar.online stores when you sign in with Google, why, and how to delete it.',
);

export default function Privacy() {
  return (
    <Document title="Privacy" updated="2 December 2026">
      <p>
        matabar.online is a personal site whose apps share one sign-in with
        Google. This page says what it stores about you when you sign in, why,
        and how to remove it.
      </p>

      <h2>What is stored</h2>
      <p>When you sign in with Google, the site keeps an account with:</p>
      <ul>
        <li>
          your Google account&apos;s email address and whether Google has
          verified it;
        </li>
        <li>
          your name and profile picture address, as your Google account shows
          them;
        </li>
        <li>
          an account id, the id of your Google account, and when the account was
          created and last signed in.
        </li>
      </ul>
      <p>
        Nothing else is collected: no password (Google handles the sign-in), no
        contacts, no location, no analytics and no advertising.
      </p>

      <h2>Why</h2>
      <p>
        Only to let you sign in, keep you signed in, and show your name on the
        site and on other apps under matabar.online. The data is not sold,
        shared or used for anything else.
      </p>

      <h2>Where it is kept</h2>
      <p>
        Accounts are held in Google Cloud Identity Platform, which processes
        them on the site&apos;s behalf. The site keeps no account database of
        its own.
      </p>

      <h2>Server logs</h2>
      <p>
        Like any website, every request (signed in or not) is recorded in Google
        Cloud&apos;s request logs: IP address, browser, page and time. They are
        used only to run and secure the site and are deleted after the retention
        period (30 days by default).
      </p>

      <h2>Cookies</h2>
      <p>
        Signing in sets one cookie, <code>__Secure-matabar-session</code>, for
        matabar.online and its subdomains. It is a signed token that contains
        your account id, email address, name and picture address; scripts on the
        pages cannot read it. It lasts 14 days, is removed when you sign out,
        and is needed for sign-in to work. While you sign in, whether in a
        pop-up or by a full-page redirect to Google, the sign-in may keep
        temporary state in this site&apos;s browser storage. There are no other
        cookies and no tracking.
      </p>

      <h2>Deleting your account</h2>
      <p>
        Open the account page while signed in and choose{' '}
        <strong>Delete account</strong>. Your account and the data above are
        removed from Identity Platform at once and the cookie in that browser is
        cleared. A session still open in another browser can no longer manage or
        delete the account, and expires within 14 days. There is no other
        contact address for privacy requests: deletion is self-service.
      </p>

      <h2>Changes</h2>
      <p>
        If this page changes, the date above changes with it. See also the{' '}
        <Link href="/terms">terms of use</Link>.
      </p>
    </Document>
  );
}
