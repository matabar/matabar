import {describe, expect, test} from 'bun:test';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {renderToStaticMarkup} from 'react-dom/server';

import {NameField, nameError} from '../app/(site)/account/name-field';
import {
  PhotoSection,
  photoError,
  photoSaved,
  type PhotoError,
  type PhotoSaved,
} from '../app/(site)/account/photo-section';
import {Checkbox} from '../components/ui/checkbox';
import {Landing} from '../app/_components/landing';
import {SiteFooter, SiteHeader} from '../app/_components/site-chrome';
import {StatusPage} from '../app/_components/status-page';
import {ThemeSwitch} from '../app/_components/theme-switch';
import type {Profile} from '../lib/db/types';
import {Dialog} from '../components/ui/dialog';
import {CropperBody} from '../app/(site)/account/photo-upload-form';
import {MAX_INPUT_PIXELS} from '../lib/photos';
import {FRAMING_FIELDS} from '../lib/photos/framing';

const named = {displayName: 'Ada Lovelace', photoVersion: null};
const signedOut = renderToStaticMarkup(<Landing signedIn={false} />);

test('the landing page shows the domain as its heading', () => {
  expect(signedOut).toContain('<h1');
  expect(signedOut).toContain('matabar.online');
});

test('the header brand is the plain text matabar.online', () => {
  const html = renderToStaticMarkup(<SiteHeader account={null} />);
  expect(html).toContain('>matabar.online</a>');
  expect(html).not.toContain('$ matabar');
  expect(html).not.toContain('font-mono');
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
    <SiteHeader account={{displayName: 'שָׁלוֹם <b>', photoVersion: null}} />,
  );
  expect(hebrew).toContain('<bdi dir="auto">שָׁלוֹם &lt;b&gt;</bdi>');
  expect(hebrew.match(/href="[^"]*"/g)).toEqual([
    'href="#main"',
    'href="/"',
    'href="/docs"',
    'href="/account"',
  ]);
  const unnamed = renderToStaticMarkup(
    <SiteHeader account={{displayName: null, photoVersion: null}} />,
  );
  expect(unnamed).toMatch(/href="\/account"[^>]*>Account<\/a>/);
});

test('the theme switch is a labelled icon button for light, dark and system', () => {
  const html = renderToStaticMarkup(<ThemeSwitch />);
  expect(html).toMatch(/<button[^>]*aria-haspopup="menu"/);
  expect(html).toContain('<span class="sr-only">Toggle theme</span>');
  expect(html).toContain('aria-expanded="false"');
});

test('every header and footer link is a shadcn button, with no custom styling', () => {
  const html = renderToStaticMarkup(
    <>
      <SiteHeader account={null} />
      <SiteFooter />
    </>,
  );
  const controls = html.match(/<a\b[^>]*>/g) ?? [];
  const links = controls.filter(c => !c.includes('href="#main"'));
  expect(links.length).toBeGreaterThan(3);
  for (const c of links) expect(c).toContain('data-slot="button"');
  expect(html).not.toContain('min-h-11');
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
    <StatusPage title="No such page">Gone.</StatusPage>,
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

test('the deletion confirmation posts confirm=delete from a form', () => {
  const html = renderToStaticMarkup(
    <form>
      <Checkbox name="confirm" value="delete" required />
    </form>,
  );
  const input = html.match(/<input[^>]*>/)?.[0] ?? '';
  expect(input).toContain('type="checkbox"');
  expect(input).toContain('name="confirm"');
  expect(input).toContain('value="delete"');
  expect(input).toContain('required');
});

test('only the known name errors are shown', () => {
  expect(nameError('empty')).toBe('empty');
  expect(nameError('too-long')).toBe('too-long');
  expect(nameError('<script>')).toBeNull();
  expect(nameError(['empty'])).toBeNull();
});

test('the header hides the initials from screen readers and shows the name once', () => {
  // The photo loads in the browser (Radix Avatar), so the server markup holds
  // the initials, which stay decoration beside the name.
  for (const photoVersion of [7, null]) {
    const html = renderToStaticMarkup(
      <SiteHeader account={{displayName: 'Ada Lovelace', photoVersion}} />,
    );
    expect(html).toMatch(/<span[^>]*aria-hidden="true"[^>]*>AL<\/span>/);
    expect(html).toContain('<bdi dir="auto">Ada Lovelace</bdi>');
  }
});

describe('the account page photo section', () => {
  const profile = {
    displayName: 'Ada',
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };
  const render = (
    extra: Partial<Profile>,
    error: PhotoError | null = null,
    saved: PhotoSaved | null = null,
  ) =>
    renderToStaticMarkup(
      <PhotoSection
        profile={{...profile, ...extra}}
        error={error}
        saved={saved}
      />,
    );

  test('offers what applies to the current photo', () => {
    const google = render({photoVersion: 3});
    expect(google).toContain('Remove photo');
    expect(google).not.toContain('Use my Google photo');
    expect(google).toMatch(/<span[^>]*aria-hidden="true"[^>]*>A<\/span>/);

    const failed = render({});
    expect(failed).toContain('Use my Google photo');
    expect(failed).toContain('Remove photo');

    const none = render({photoSource: 'none'});
    expect(none).toContain('Use my Google photo');
    expect(none).not.toContain('Remove photo');
    expect(none).toMatch(/aria-hidden="true"[^>]*>A<\/span>/);

    for (const html of [google, failed, none])
      for (const form of html.match(/<form[^>]*>/g) ?? [])
        expect(form).toMatch(
          /action="\/api\/account\/photo(\/google|\/remove)?"[^>]* method="post"/,
        );
  });

  test('always offers an upload form that works without JavaScript', () => {
    for (const extra of [
      {photoVersion: 3},
      {},
      {photoSource: 'none' as const},
    ]) {
      const html = render(extra);
      expect(html).toMatch(
        /<form[^>]*action="\/api\/account\/photo" encType="multipart\/form-data" method="post">/,
      );
      expect(html).toMatch(/<label [^>]*for="photo-file"/);
      const input = html.match(/<input [^>]*id="photo-file"[^>]*>/)?.[0] ?? '';
      for (const attribute of [
        'type="file"',
        'name="photo"',
        'accept="image/jpeg,image/png,image/webp"',
        'required=""',
        'aria-describedby="photo-file-hint"',
      ])
        expect(input).toContain(attribute);
      expect(html).toContain('up to 10 MB');
      expect(html).toContain('href="/terms"');
      // Without JavaScript no framing is sent, so the server uses the centre
      // square; the cropper's dialog stays closed and adds no field.
      expect(html).toContain('the centre square is used');
      const form = html.match(
        /<form[^>]*action="\/api\/account\/photo" [^>]*>[\s\S]*?<\/form>/,
      )?.[0];
      expect(form).toBeDefined();
      for (const field of Object.values(FRAMING_FIELDS))
        expect(form).not.toContain(`name="${field}"`);
      // The cropper is a shadcn Dialog: closed, it renders nothing.
      expect(html).not.toContain('role="dialog"');
      expect(html).not.toContain('<canvas');
    }
  });

  test('the cropper offers each control by name', () => {
    // The Dialog's portal renders nothing on the server, so its content is
    // rendered inside an open Dialog root.
    const html = renderToStaticMarkup(
      <Dialog open>
        <CropperBody
          setCanvas={() => {}}
          view={null}
          largest={1}
          announcement=""
          handlers={{}}
          onZoom={() => {}}
          onTurn={() => {}}
          onCancel={() => {}}
          onSave={() => {}}
        />
      </Dialog>,
    );
    for (const text of [
      '>Frame your photo<',
      '>Rotate left<',
      '>Rotate right<',
      '>Cancel<',
      '>Save photo<',
      '>Zoom<',
    ])
      expect(html).toContain(text);
    expect(html).toContain('id="photo-zoom-label"');
    expect(html).toContain('role="slider"');
    expect(html).toMatch(/<canvas [^>]*tabindex="0"[^>]*aria-label="[^"]+"/);
    expect(html).toMatch(/aria-live="polite"/);
  });

  test('names each refused upload, as an alert', () => {
    const messages: Array<[PhotoError, RegExp]> = [
      ['photo-too-big', /over 10 MB/],
      ['photo-missing', /Choose a photo/],
      ['photo-heic', /HEIC photos/],
      ['photo-type', /not a JPEG, PNG or WebP/],
      [
        'photo-pixels',
        new RegExp(`over ${MAX_INPUT_PIXELS / 1_000_000} megapixels`),
      ],
      ['photo-unreadable', /could not be read/],
      ['photo-busy', /busy with other photos/],
      ['photo-slow', /took too long/],
      ['photo-framing', /framing of that photo could not be read/],
      ['photo-small-crop', /less than 64 × 64 pixels/],
    ];
    for (const [code, text] of messages) {
      expect(photoError(code)).toBe(code);
      const html = render({}, code);
      expect(html).toMatch(/role="alert"/);
      expect(html).toMatch(text);
    }
  });

  test('shows a result in the status line and an error as an alert', () => {
    expect(render({photoVersion: 3}, null, 'photo')).toMatch(
      /role="status"[^>]*>Photo updated\.</,
    );
    expect(render({photoSource: 'none'}, 'photo-limit')).toMatch(
      /role="alert"[^>]*>You have changed your photo 20 times today/,
    );
    expect(photoError('photo-google')).toBe('photo-google');
    expect(photoError('<script>')).toBeNull();
    expect(photoSaved('photo-removed')).toBe('photo-removed');
    expect(photoSaved('name')).toBeNull();
  });
});
