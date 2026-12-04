import type {Metadata} from 'next';
import Link from 'next/link';

import {siteName, siteUrl} from '../../lib/site';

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

/** Layout for the text pages (privacy, terms): a readable column on the terminal theme. */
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
    <main className="mx-auto max-w-2xl px-4 py-10 leading-relaxed">
      <p className="mb-8">
        <Link
          href="/"
          className="text-primary underline-offset-4 hover:underline"
        >
          <span aria-hidden="true">← </span>matabar.online
        </Link>
      </p>
      <h1 className="mb-2 text-2xl font-bold">{title}</h1>
      <p className="mb-8 text-sm opacity-70">Last updated {updated}</p>
      <div className="space-y-4 [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-bold [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4 [&_li]:ml-6 [&_li]:list-disc">
        {children}
      </div>
    </main>
  );
}
