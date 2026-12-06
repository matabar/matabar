import {expect, test} from 'bun:test';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';

import {NameField, nameError} from '../app/(site)/account/name-field';
import {Landing} from '../app/_components/landing';
import {SiteFooter, SiteHeader} from '../app/_components/site-chrome';
import {StatusPage} from '../app/_components/status-page';
import {ThemeSwitch} from '../app/_components/theme-switch';

const named = {displayName: 'Ada Lovelace'};
const signedOut = renderToStaticMarkup(<Landing signedIn={false} />);

test('the landing page shows the domain as its heading', () => {
  expect(signedOut).toContain('<h1');
  expect(signedOut).toContain('matabar.online');
});

test('the landing page is the main landmark the skip link targets', () => {
  expect(signedOut).toContain('<main id="main"');
});

test('signed out, the header offers Sign in and Docs; signed in, the name and the account page', () => {
  const out = renderToStaticMarkup(<SiteHeader account={null} />);
  const inn = renderToStaticMarkup(<SiteHeader account={named} />);
  expect(out).toContain('>Sign in<');
  expect(out).toContain('href="/docs"');
  expect(out).toContain('Skip to content');
  expect(out).not.toContain('Register');
  expect(out).not.toContain('href="/account"');
  expect(inn).toContain('Ada Lovelace');
  expect(inn).toContain('href="/account"');
  expect(inn).not.toContain('>Sign in<');
  expect(inn).not.toContain('Signed in as');
});

test('the header shows a name in its own direction, as text, and "Account" before one is set', () => {
  const hebrew = renderToStaticMarkup(
    <SiteHeader account={{displayName: 'שָׁלוֹם <b>'}} />,
  );
  expect(hebrew).toContain('<bdi dir="auto">שָׁלוֹם &lt;b&gt;</bdi>');
  expect(hebrew.match(/href="[^"]*"/g)).toEqual([
    'href="#main"',
    'href="/"',
    'href="/docs"',
    'href="/account"',
  ]);
  const unnamed = renderToStaticMarkup(
    <SiteHeader account={{displayName: null}} />,
  );
  expect(unnamed).toMatch(/href="\/account"[^>]*>Account<\/a>/);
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
      <SiteHeader account={null} />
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
  expect(renderToStaticMarkup(<Landing signedIn={false} deleted />)).toContain(
    'Your account has been deleted.',
  );
  expect(renderToStaticMarkup(<Landing signedIn deleted />)).not.toContain(
    'deleted',
  );
});

test('every internal link of the page, header and footer points to an existing route', () => {
  for (const html of [
    renderToStaticMarkup(<SiteHeader account={null} />),
    renderToStaticMarkup(<SiteHeader account={named} />),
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
  const gone = renderToStaticMarkup(<Landing signedIn={false} deleted />);
  expect(gone).toContain('role="status"');
  expect(gone).toContain('Your account has been deleted.');
  expect(signedOut).not.toContain('role="status"');
});

test("the name field ties a refused name's reason to the field, announces it and focuses the field", () => {
  const fine = renderToStaticMarkup(
    <NameField defaultValue="שָׁלוֹם" error={null} />,
  );
  expect(fine).toContain('dir="auto"');
  expect(fine).toContain('aria-describedby="display-name-hint"');
  expect(fine).not.toContain('role="alert"');
  expect(fine).not.toContain('autofocus');
  expect(fine).not.toContain('maxlength');

  const refused = renderToStaticMarkup(
    <NameField defaultValue="" error="too-long" />,
  );
  expect(refused).toContain('role="alert"');
  expect(refused).toContain('id="display-name-error"');
  expect(refused).toContain(
    'aria-describedby="display-name-error display-name-hint"',
  );
  expect(refused).toContain('aria-invalid="true"');
  expect(refused).toContain('autofocus=""');
  expect(refused).toContain('at most 40 characters');
});

test('only the known name errors are shown', () => {
  expect(nameError('empty')).toBe('empty');
  expect(nameError('too-long')).toBe('too-long');
  expect(nameError('<script>')).toBeNull();
  expect(nameError(['empty'])).toBeNull();
});
