import type {Metadata} from 'next';
import Link from 'next/link';

import {Document, documentMetadata} from '@/app/_components/document';

export const metadata: Metadata = documentMetadata(
  '/terms',
  'Terms of use',
  'The terms of use of matabar.online and its accounts.',
);

export default function Terms() {
  return (
    <Document title="Terms of use" updated="6 December 2026">
      <p>
        By using matabar.online or signing in to it, you accept these terms.
      </p>

      <h2>The service</h2>
      <p>
        matabar.online is a personal site. It is provided as it is, free of
        charge, without any guarantee that it is available, correct or fit for a
        purpose, and it may change or stop at any time.
      </p>

      <h2>Your account</h2>
      <ul>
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
      </ul>

      <h2>Photos you upload</h2>
      <p>
        A photo you upload as your profile photo must be yours to use: you took
        it or have the right to use it, and showing it is lawful. Only you see
        it on the site.
      </p>

      <h2>Acceptable use</h2>
      <p>
        Do not try to break, overload or get around the security of the site,
        and do not use it for anything unlawful.
      </p>

      <h2>Liability</h2>
      <p>
        To the extent the law allows, the site&apos;s operator is not liable for
        any loss from using the site.
      </p>

      <h2>Privacy and changes</h2>
      <p>
        What is stored about you is described on the{' '}
        <Link href="/privacy">privacy page</Link>. These terms may change; the
        date above shows the latest version.
      </p>
    </Document>
  );
}
