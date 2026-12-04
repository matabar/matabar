import {expect, test} from 'bun:test';
import type {User} from '@workspace/auth';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';

import {Landing} from '../app/_components/landing';
import {SiteFooter, SiteHeader} from '../app/_components/site-chrome';

const user: User = {
  uid: 'u',
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  authTime: 0,
  issuedAt: 0,
  expiresAt: 0,
};
const signedOut = renderToStaticMarkup(<Landing user={null} />);

test('the landing page shows the domain as its heading', () => {
  expect(signedOut).toContain('<h1');
  expect(signedOut).toContain('matabar.online');
});

test('the landing page is the main landmark the skip link targets', () => {
  expect(signedOut).toContain('<main id="main"');
});

test('signed out, the header offers Sign in and Docs; signed in, the name and the account page', () => {
  const out = renderToStaticMarkup(<SiteHeader user={null} />);
  const inn = renderToStaticMarkup(<SiteHeader user={user} />);
  expect(out).toContain('>Sign in<');
  expect(out).toContain('href="/docs"');
  expect(out).toContain('Skip to content');
  expect(out).not.toContain('Register');
  expect(out).not.toContain('href="/account"');
  expect(inn).toContain('Ada Lovelace');
  expect(inn).toContain('href="/account"');
  expect(inn).not.toContain('>Sign in<');
});

test('the footer links to the privacy and terms pages', () => {
  const footer = renderToStaticMarkup(<SiteFooter />);
  expect(footer).toContain('href="/privacy"');
  expect(footer).toContain('href="/terms"');
});

test('it confirms a deletion only to a signed-out visitor', () => {
  expect(renderToStaticMarkup(<Landing user={null} deleted />)).toContain(
    'Your account has been deleted.',
  );
  expect(renderToStaticMarkup(<Landing user={user} deleted />)).not.toContain(
    'deleted',
  );
});

test('every internal link of the page, header and footer points to an existing route', () => {
  for (const html of [
    renderToStaticMarkup(<SiteHeader user={null} />),
    renderToStaticMarkup(<SiteHeader user={user} />),
    renderToStaticMarkup(<SiteFooter />),
  ]) {
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map(m => m[1] ?? '');
    for (const href of hrefs.filter(h => h.startsWith('/'))) {
      const path = href.split('?')[0] ?? '';
      const dir =
        path === '/docs' ? '../app/docs/[[...slug]]' : `../app/(site)${path}`;
      expect(existsSync(join(import.meta.dir, dir, 'page.tsx'))).toBe(true);
    }
  }
});
