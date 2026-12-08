import type {Metadata, Viewport} from 'next';
import {headers} from 'next/headers';
import {ThemeProvider} from 'next-themes';

import {NONCE_HEADER} from '../lib/security-headers';
import {openGraph, siteDescription, siteName, siteUrl} from '../lib/site';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: siteName,
  description: siteDescription,
  openGraph,
  twitter: {
    card: 'summary_large_image',
    title: siteName,
    description: siteDescription,
  },
};

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    {media: '(prefers-color-scheme: light)', color: '#ffffff'},
    {media: '(prefers-color-scheme: dark)', color: '#0a0a0a'},
  ],
};

export default async function RootLayout({
  children,
}: Readonly<{children: React.ReactNode}>) {
  // The request's CSP nonce (set by proxy.ts), for the next-themes script.
  // Reading the request headers also renders every page per request, which a
  // nonce needs: a prerendered page would carry none (#200).
  const nonce = (await headers()).get(NONCE_HEADER) ?? undefined;
  return (
    // next-themes sets the `dark` class (and `color-scheme`) on <html> before
    // the first paint, from the system preference: the theme tokens in
    // app/theme.css switch on that class. It changes the attributes React
    // rendered, hence suppressHydrationWarning. There is no theme switch yet,
    // so the site always follows the system.
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
          nonce={nonce}
        >
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
