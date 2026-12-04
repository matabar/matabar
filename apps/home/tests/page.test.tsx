import {expect, test} from 'bun:test';
import type {User} from '@workspace/auth';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';

import {Landing} from '../app/_components/landing';

const user: User = {
  uid: 'u',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  authTime: 0,
  issuedAt: 0,
  expiresAt: 0,
};
const signedOut = renderToStaticMarkup(<Landing user={null} />);
const signedIn = renderToStaticMarkup(<Landing user={user} />);

test('the landing page shows the domain as its heading', () => {
  expect(signedOut).toContain('<h1');
  expect(signedOut).toContain('matabar.online');
});

test('the landing page links to the privacy and terms pages', () => {
  expect(signedOut).toContain('href="/privacy"');
  expect(signedOut).toContain('href="/terms"');
});

test('signed out, it offers Register and Log in; signed in, the name and the account page', () => {
  expect(signedOut).toContain('>Register<');
  expect(signedOut).toContain('>Log in<');
  expect(signedOut).not.toContain('href="/account"');
  expect(signedIn).toContain('Ada Lovelace');
  expect(signedIn).toContain('href="/account"');
  expect(signedIn).not.toContain('>Log in<');
});

test('it confirms a deletion only to a signed-out visitor', () => {
  expect(renderToStaticMarkup(<Landing user={null} deleted />)).toContain(
    'Your account has been deleted.',
  );
  expect(renderToStaticMarkup(<Landing user={user} deleted />)).not.toContain(
    'deleted',
  );
});

test('every internal link points to an existing route', () => {
  for (const html of [signedOut, signedIn]) {
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map(m => m[1] ?? '');
    for (const href of hrefs.filter(h => h.startsWith('/'))) {
      expect(
        existsSync(
          join(import.meta.dir, '../app', href.split('?')[0] ?? '', 'page.tsx'),
        ),
      ).toBe(true);
    }
  }
});
