'use client';

import './globals.css';

/**
 * The last resort: shown when the root layout itself throws. It replaces the
 * root layout, so it renders its own <html> and <body> and cannot use the
 * site chrome or the theme provider, so it always shows the light theme.
 */
export default function GlobalError({reset}: {reset: () => void}) {
  return (
    <html lang="en">
      <head>
        <title>Something went wrong · matabar.online</title>
        <meta name="robots" content="noindex, nofollow" />
      </head>
      <body className="font-mono">
        <main id="main" className="mx-auto max-w-2xl px-4 py-10">
          <p className="mb-2 text-sm opacity-70">$ exit 1</p>
          <h1 className="mb-4 text-2xl font-bold">Something went wrong</h1>
          <p className="mb-6 leading-relaxed">
            The site could not be shown. Trying again often works; if it keeps
            failing, come back later.
          </p>
          <button
            type="button"
            onClick={reset}
            className="mr-6 min-h-11 cursor-pointer bg-primary px-4 text-primary-foreground"
          >
            Try again
          </button>
          {/* A plain link: the router itself may be what failed. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- the router may be the failure */}
          <a href="/" className="text-primary underline underline-offset-4">
            Home
          </a>
        </main>
      </body>
    </html>
  );
}
