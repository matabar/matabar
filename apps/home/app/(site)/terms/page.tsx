import type {Metadata} from 'next';

import {Document, documentMetadata} from '@/app/_components/document';
import {H2, List, P, TextLink} from '@/app/_components/typography';

export const metadata: Metadata = documentMetadata(
  '/terms',
  'Terms of use',
  'The terms of use of matabar.online and its accounts.',
);

export default function Terms() {
  return (
    <Document title="Terms of use" updated="6 December 2026">
      <P>
        By using matabar.online or signing in to it, you accept these terms.
      </P>

      <H2>The service</H2>
      <P>
        matabar.online is a personal site. It is provided as it is, free of
        charge, without any guarantee that it is available, correct or fit for a
        purpose, and it may change or stop at any time.
      </P>

      <H2>Your account</H2>
      <List>
        <li>
          You sign in with your own Google account. Anyone with a Google account
          may register.
        </li>
        <li>You are responsible for what is done with your account.</li>
        <li>You can delete your account at any time from the account page.</li>
        <li>
          An account may be removed if it is used to abuse or attack the site or
          other people.
        </li>
      </List>

      <H2>Photos you upload</H2>
      <P>
        A photo you upload as your profile photo must be yours to use: you took
        it or have the right to use it, and showing it is lawful. Only you see
        it on the site.
      </P>

      <H2>Acceptable use</H2>
      <P>
        Do not try to break, overload or get around the security of the site,
        and do not use it for anything unlawful.
      </P>

      <H2>Liability</H2>
      <P>
        To the extent the law allows, the site&apos;s operator is not liable for
        any loss from using the site.
      </P>

      <H2>Privacy and changes</H2>
      <P>
        What is stored about you is described on the{' '}
        <TextLink href="/privacy">privacy page</TextLink>. These terms may
        change; the date above shows the latest version.
      </P>
    </Document>
  );
}
