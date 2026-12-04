// What the site says about itself to crawlers and link previews: the one place
// for the address, the name and the pages that belong in the sitemap.

export const siteUrl = 'https://matabar.online';
export const siteName = 'matabar.online';

// A neutral placeholder; the wording of the description belongs to #186.
export const siteDescription = 'matabar.online';

// Public pages, as paths from the root. The sitemap lists these and then every
// /docs page, which lib/docs-markdown.ts reads from the docs/ folder. To add a
// public page, append its path here.
export const sitePages: readonly string[] = ['/', '/privacy', '/terms'];

// Paths crawlers are asked to skip: signed-in or state-changing routes, which
// hold nothing to index. Everything else, /docs included, stays open.
export const crawlerDisallow: readonly string[] = [
  '/account',
  '/logout',
  '/api/',
];

// The Open Graph fields every page shares. Next.js merges metadata one level
// deep, so a page that sets its own `openGraph` spreads this in.
export const openGraph = {
  title: siteName,
  description: siteDescription,
  siteName,
  type: 'website',
} as const;
