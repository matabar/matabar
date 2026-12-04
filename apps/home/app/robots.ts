import type {MetadataRoute} from 'next';

import {crawlerDisallow, siteUrl} from '../lib/site';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {userAgent: '*', allow: '/', disallow: [...crawlerDisallow]},
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
