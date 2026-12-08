import {expect, test} from 'bun:test';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';

import Privacy from '../app/(site)/privacy/page';
import Terms from '../app/(site)/terms/page';

const pages = {
  '/privacy': renderToStaticMarkup(<Privacy />),
  '/terms': renderToStaticMarkup(<Terms />),
};

test('the privacy page says what is stored and how to delete it, with no contact address', () => {
  const html = pages['/privacy'];
  for (const text of [
    'email address',
    'name and profile picture',
    'Delete account',
    '14 days',
    '__Host-matabar-session',
    'display name',
    'profile photo',
    '256 × 256',
    'a photo you upload',
    'its metadata',
    'Firestore',
    'europe-west4',
    'recovery copies expire within 7 days',
    'https://docs.cloud.google.com/security/deletion',
    'It starts when you open the sign-in page',
    'until you reload or close the tab',
  ]) {
    expect(html).toContain(text);
  }
  expect(html).not.toContain('__Secure-matabar-session');
  expect(html).not.toContain('other apps under matabar.online');
  expect(html).not.toContain('apps share one sign-in');
  expect(html).not.toContain('keeps no account database');
  expect(html).not.toMatch(/mailto:|@[a-z0-9-]+\.[a-z]/i);
});

test('the terms say an uploaded photo must be yours to use and lawful', () => {
  expect(pages['/terms']).toContain('Photos you upload');
  expect(pages['/terms']).toContain('must be yours to use');
  expect(pages['/terms']).toContain('lawful');
});

test('every internal link on the text pages points to an existing route', () => {
  for (const html of Object.values(pages)) {
    const hrefs = [...html.matchAll(/href="(\/[^"]*)"/g)].map(m => m[1] ?? '/');
    for (const href of hrefs) {
      const dir = join(import.meta.dir, '../app/(site)', href);
      expect(existsSync(join(dir, 'page.tsx'))).toBe(true);
    }
  }
});

test('the text pages carry no hand-written prose styling', () => {
  for (const html of Object.values(pages)) {
    expect(html).not.toMatch(/\[&_|text-\[|font-mono opacity/);
    expect(html).toContain('<h1 class="scroll-m-20');
    expect(html).toContain('<h2 class="scroll-m-20');
  }
});
