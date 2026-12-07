import type {Metadata} from 'next';

import {H1, Muted} from '@/app/_components/typography';
import {siteName, siteUrl} from '@/lib/site';

/** Page metadata with its own canonical address and link preview. */
export function documentMetadata(
  path: string,
  title: string,
  description: string,
): Metadata {
  const url = `${siteUrl}${path}`;
  return {
    title: `${title} · matabar.online`,
    description,
    alternates: {canonical: url},
    openGraph: {
      title: `${title} · matabar.online`,
      description,
      siteName,
      url,
      type: 'website',
    },
    // Metadata is merged one level deep, so a page that sets openGraph or
    // twitter must repeat the layout's fields it wants to keep.
    twitter: {
      card: 'summary_large_image',
      title: `${title} · matabar.online`,
      description,
    },
  };
}

/** Layout for the text pages (privacy, terms): a readable column. */
export function Document({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: React.ReactNode;
}) {
  return (
    <main id="main" className="mx-auto max-w-2xl space-y-4 px-4 py-10">
      <H1>{title}</H1>
      <Muted>Last updated {updated}</Muted>
      {children}
    </main>
  );
}
