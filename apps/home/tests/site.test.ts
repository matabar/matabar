import {expect, test} from 'bun:test';
import {existsSync} from 'node:fs';
import {join} from 'node:path';

import robots from '../app/robots';
import sitemap from '../app/sitemap';
import {sitePages, siteUrl} from '../lib/site';

const app = join(import.meta.dirname, '../app');

test('robots.txt allows the site, skips signed-in routes and names the sitemap', () => {
  const r = robots();
  const rule = [r.rules].flat()[0];
  if (!rule) throw new Error('robots has no rule');
  expect(rule.allow).toBe('/');
  expect(rule.disallow).toEqual(['/account', '/logout', '/api/']);
  // The planned /docs section must stay crawlable.
  expect(rule.disallow).not.toContain('/docs');
  expect(r.sitemap).toBe(`${siteUrl}/sitemap.xml`);
});

test('the sitemap lists every public page with an absolute address', () => {
  const urls = sitemap().map(entry => entry.url);
  expect(urls.slice(0, sitePages.length)).toEqual([
    'https://matabar.online/',
    'https://matabar.online/privacy',
    'https://matabar.online/terms',
  ]);
});

test('the sitemap lists the docs pages, each once and as an absolute address', () => {
  const urls = sitemap().map(entry => entry.url);
  const docs = urls.slice(sitePages.length);
  expect(docs).toContain('https://matabar.online/docs');
  expect(docs).toContain('https://matabar.online/docs/apps/home');
  expect(docs.every(url => url.startsWith('https://matabar.online/docs'))).toBe(
    true,
  );
  expect(new Set(urls).size).toBe(urls.length);
});

test('every sitemap path is an existing route', () => {
  for (const path of sitePages) {
    const dir = path === '/' ? join(app, '(site)') : join(app, '(site)', path);
    expect(existsSync(join(dir, 'page.tsx'))).toBe(true);
  }
});

test('the icon and preview image files exist', () => {
  for (const file of [
    'icon.svg',
    'apple-icon.png',
    'favicon.ico',
    'opengraph-image.tsx',
  ]) {
    expect(existsSync(join(app, file))).toBe(true);
  }
});
