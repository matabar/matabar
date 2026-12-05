import {expect, test} from 'bun:test';
import type {User} from '@workspace/auth';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';

import {Landing} from '../app/_components/landing';
import {SiteFooter, SiteHeader} from '../app/_components/site-chrome';
import {StatusPage} from '../app/_components/status-page';
import {ThemeSwitch} from '../app/_components/theme-switch';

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

test('the theme switch is a labelled button naming both themes', () => {
  const html = renderToStaticMarkup(<ThemeSwitch />);
  expect(html).toContain('aria-label="Switch colour theme"');
  expect(html).toContain('>Dark<');
  expect(html).toContain('>Light<');
});

test('every header and footer control is at least 44px high', () => {
  const html = renderToStaticMarkup(
    <>
      <SiteHeader user={null} />
      <SiteFooter />
    </>,
  );
  const controls = html.match(/<(a|button)\b[^>]*>/g) ?? [];
  const interactive = controls.filter(c => !c.includes('href="#main"'));
  expect(interactive.length).toBeGreaterThan(4);
  for (const c of interactive) expect(c).toContain('min-h-11');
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

test('the 404 page names the problem and links home, to the docs and to sign-in', () => {
  const html = renderToStaticMarkup(
    <StatusPage command="cd /this-page" title="No such page">
      Gone.
    </StatusPage>,
  );
  expect(html).toContain('<main id="main"');
  expect(html).toContain('No such page');
  expect(html).toContain('href="/"');
  expect(html).toContain('href="/docs"');
  expect(html).toContain('href="/login"');
});

test('/register redirects to /login and the error pages are noindex', async () => {
  const config = (await import('../next.config')).default;
  const redirects = await config.redirects?.();
  expect(redirects).toContainEqual({
    source: '/register',
    destination: '/login',
    permanent: false,
  });
  const {metadata} = await import('../app/not-found');
  expect(metadata.robots).toEqual({index: false, follow: false});
  const global = await Bun.file(
    new URL('../app/global-error.tsx', import.meta.url),
  ).text();
  expect(global).toContain('name="robots" content="noindex');
});

test('the landing page says what the site is and links to the docs', () => {
  expect(signedOut).toContain('A personal site by matabar');
  expect(signedOut).toContain('href="/docs"');
});

test('the account-deleted note is a status region, only when signed out', () => {
  const gone = renderToStaticMarkup(<Landing user={null} deleted />);
  expect(gone).toContain('role="status"');
  expect(gone).toContain('Your account has been deleted.');
  expect(signedOut).not.toContain('role="status"');
});
