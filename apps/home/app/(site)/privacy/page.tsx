import type {Metadata} from 'next';

import {Document, documentMetadata} from '@/app/_components/document';
import {
  ExternalLink,
  H2,
  InlineCode,
  List,
  P,
  TextLink,
} from '@/app/_components/typography';

export const metadata: Metadata = documentMetadata(
  '/privacy',
  'Privacy',
  'What matabar.online stores when you sign in with Google, why, and how to delete it.',
);

export default function Privacy() {
  return (
    <Document title="Privacy" updated="7 December 2026">
      <P>
        matabar.online is a personal site with sign-in through Google. This page
        says what it stores about you when you sign in, why, and how to remove
        it.
      </P>

      <H2>What is stored</H2>
      <P>When you sign in with Google, the site keeps an account with:</P>
      <List>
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
      </List>
      <P>
        Nothing else is collected: no password (Google handles the sign-in), no
        contacts, no location, no analytics and no advertising.
      </P>

      <H2>Why</H2>
      <P>
        Only to let you sign in, keep you signed in, and show your display name
        and photo to you on the site. Nobody else sees it. The data is not sold,
        shared or used for anything else.
      </P>

      <H2>Where it is kept</H2>
      <P>
        Accounts are held in Google Cloud Identity Platform, which processes
        them on the site&apos;s behalf. Your display name and photo are kept in
        the site&apos;s own database, Google Cloud Firestore in the{' '}
        <InlineCode>europe-west4</InlineCode> region (the Netherlands), which
        only the site&apos;s server can read. The site&apos;s server fetches
        your Google photo itself, so Google sees the request come from the site,
        not from your browser.
      </P>

      <H2>Server logs</H2>
      <P>
        Like any website, every request (signed in or not) is recorded in Google
        Cloud&apos;s request logs: IP address, browser, page and time. They are
        used only to run and secure the site and are deleted after the retention
        period (30 days by default).
      </P>

      <H2>Cookies</H2>
      <P>
        Signing in sets one cookie,{' '}
        <InlineCode>__Host-matabar-session</InlineCode>, for matabar.online
        only. It is a signed token that contains your account id, email address,
        name and picture address; scripts on the pages cannot read it. It lasts
        14 days, is removed when you sign out, and is needed for sign-in to
        work. While you sign in, whether in a pop-up or by a full-page redirect
        to Google, the sign-in may keep temporary state in this site&apos;s
        browser storage. The site sets no other cookies and does no tracking;
        Google reCAPTCHA on the sign-in page may set Google&apos;s own (see
        below).
      </P>

      <H2>Sign-in protection</H2>
      <P>
        The sign-in page uses Google reCAPTCHA Enterprise, through Firebase App
        Check, to tell real browsers from automated sign-in attempts. It starts
        when you open the sign-in page. While it runs, reCAPTCHA collects
        information about your browser and how the pages are used and sends it
        to Google, which may set its own cookies for google.com. If you go on to
        another page of the site from the sign-in page without signing in, it
        keeps running in that tab, with its badge in the corner, until you
        reload or close the tab; signing in ends it. Google returns a
        short-lived token to your browser, which sends it only to Google with
        the sign-in; the site&apos;s server never receives or stores it.
      </P>

      <H2>Deleting your account</H2>
      <P>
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
        <ExternalLink href="https://docs.cloud.google.com/security/deletion">
          deletion terms
        </ExternalLink>
        . There is no other contact address for privacy requests: deletion is
        self-service.
      </P>

      <H2>Changes</H2>
      <P>
        If this page changes, the date above changes with it. See also the{' '}
        <TextLink href="/terms">terms of use</TextLink>.
      </P>
    </Document>
  );
}
