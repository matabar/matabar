import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import defaultMdxComponents from 'fumadocs-ui/mdx';
import {DocsBody, DocsPage, DocsTitle} from 'fumadocs-ui/layouts/docs/page';

import {source} from '@/lib/docs-source';

type Props = {params: Promise<{slug?: string[]}>};

// The pages are the ones in docs/ at build time; any other /docs path is a
// 404. They render per request, like every page, for the CSP nonce (#200).
export const dynamicParams = false;

export function generateStaticParams() {
  return source.generateParams();
}

export async function generateMetadata({params}: Props): Promise<Metadata> {
  const page = source.getPage((await params).slug);
  if (!page) notFound();
  return {title: `${page.data.title} · matabar.online docs`};
}

export default async function Page({params}: Props) {
  const page = source.getPage((await params).slug);
  if (!page) notFound();
  const MDX = page.data.body;
  return (
    <DocsPage toc={page.data.toc}>
      <DocsTitle>{page.data.title}</DocsTitle>
      <DocsBody>
        <MDX components={defaultMdxComponents} />
      </DocsBody>
    </DocsPage>
  );
}
