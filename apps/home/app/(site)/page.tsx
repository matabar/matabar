import type {Metadata} from 'next';

import {Landing} from '@/app/_components/landing';
import {currentHeaderAccount} from '@/lib/server';
import {openGraph} from '@/lib/site';

// The home page is the canonical address of the site; other pages set their own.
export const metadata: Metadata = {
  alternates: {canonical: '/'},
  openGraph: {...openGraph, url: '/'},
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{deleted?: string | string[]}>;
}) {
  const deleted = (await searchParams).deleted === '1';
  return (
    <Landing
      signedIn={(await currentHeaderAccount()) !== null}
      deleted={deleted}
    />
  );
}
