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
    <Document title="Privacy" updated="6 December 2026">
      <p>
        matabar.online is a personal site with sign-in through Google. This page
        says what it stores about you when you sign in, why, and how to remove
        it.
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
          created and last signed in;
        </li>
        <li>
          your display name, the name the site shows for you (it starts as your
          Google name and you can change it), with when your profile was created
          and last changed and when you last signed out everywhere;
        </li>
        <li>
          your profile photo: a 256 × 256 copy of your Google profile photo,
          fetched by the site&apos;s server when you first continue and again at
          each sign-in, or of a photo you upload, unless you remove it, with
          where it comes from and how many times you changed it that day. An
          uploaded photo is turned and cut to the square you chose (the centre
          square, without JavaScript) and saved again as a new image: the file
          you sent, its name, how you framed it and its metadata (such as where
          and when it was taken) are not kept.
        </li>
      </ul>
      <p>
        Nothing else is collected: no password (Google handles the sign-in), no
        contacts, no location, no analytics and no advertising.
      </p>

      <h2>Why</h2>
      <p>
        Only to let you sign in, keep you signed in, and show your display name
        and photo to you on the site. Nobody else sees it. The data is not sold,
        shared or used for anything else.
      </p>

      <h2>Where it is kept</h2>
      <p>
        Accounts are held in Google Cloud Identity Platform, which processes
        them on the site&apos;s behalf. Your display name and photo are kept in
        the site&apos;s own database, Google Cloud Firestore in the{' '}
        <code>europe-west4</code> region (the Netherlands), which only the
        site&apos;s server can read. The site&apos;s server fetches your Google
        photo itself, so Google sees the request come from the site, not from
        your browser.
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
        Signing in sets one cookie, <code>__Host-matabar-session</code>, for
        matabar.online only. It is a signed token that contains your account id,
        email address, name and picture address; scripts on the pages cannot
        read it. It lasts 14 days, is removed when you sign out, and is needed
        for sign-in to work. While you sign in, whether in a pop-up or by a
        full-page redirect to Google, the sign-in may keep temporary state in
        this site&apos;s browser storage. There are no other cookies and no
        tracking.
      </p>

      <h2>Deleting your account</h2>
      <p>
        Open the account page while signed in and choose{' '}
        <strong>Delete account</strong>. The site erases your display name and
        photo first, then your account in Identity Platform, which signs you out
        everywhere, and clears the cookie in that browser. If they cannot be
        erased, nothing is deleted and the page asks you to try again. Once they
        are erased, a deletion that stops part way finishes by itself the next
        time you open a page of the site in that browser (other than the docs),
        or with the button on the account page. The site erases your data at
        once, its own recovery copies expire within 7 days, and Google Cloud
        then removes it from its systems under its{' '}
        <a href="https://docs.cloud.google.com/security/deletion">
          deletion terms
        </a>
        . There is no other contact address for privacy requests: deletion is
        self-service.
      </p>

      <h2>Changes</h2>
      <p>
        If this page changes, the date above changes with it. See also the{' '}
        <Link href="/terms">terms of use</Link>.
      </p>
    </Document>
  );
}
