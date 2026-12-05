import type {User} from '@workspace/auth';
import Link from 'next/link';

import {siteDescription} from '../../lib/site';

/** The landing page content; `user` is the signed-in visitor or null. */
export function Landing({
  user,
  deleted = false,
}: {
  user: User | null;
  deleted?: boolean;
}) {
  return (
    <main
      id="main"
      className="grid flex-1 place-items-center px-4 py-6 text-center"
    >
      <div>
        <h1 className="text-[clamp(1.4rem,6.5vw,2.75rem)] font-bold tracking-[-0.02em] [overflow-wrap:anywhere]">
          <span className="text-primary" aria-hidden="true">
            ${' '}
          </span>
          matabar.online
          <span
            className="animate-blink ml-[0.15em] inline-block h-[1em] w-[0.55em] bg-primary align-[-0.12em]"
            aria-hidden="true"
          />
        </h1>
        <p className="mx-auto mt-4 max-w-[40ch] text-sm">{siteDescription}</p>
        <p className="mt-4 text-sm">
          <Link
            href="/docs"
            className="inline-flex min-h-11 items-center underline underline-offset-4"
          >
            Read the docs
          </Link>
        </p>
        {deleted && !user ? (
          <p
            role="status"
            className="mx-auto mt-4 max-w-[40ch] border border-primary px-3 py-2 text-sm"
          >
            Your account has been deleted.
          </p>
        ) : null}
      </div>
    </main>
  );
}
