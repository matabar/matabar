import type {MetadataRoute} from 'next';

import {docsPages} from '../lib/docs-markdown';
import {sitePages, siteUrl} from '../lib/site';

// The public pages from lib/site.ts, then every /docs page from docs/.
export default function sitemap(): MetadataRoute.Sitemap {
  return [...sitePages, ...docsPages()].map(path => ({
    url: path === '/' ? `${siteUrl}/` : `${siteUrl}${path}`,
  }));
}
