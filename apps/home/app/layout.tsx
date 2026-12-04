import type {Metadata, Viewport} from 'next';
import {ThemeProvider} from 'next-themes';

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
    {media: '(prefers-color-scheme: light)', color: '#f6f6f3'},
    {media: '(prefers-color-scheme: dark)', color: '#0b0f0c'},
  ],
};

export default function RootLayout({
  children,
}: Readonly<{children: React.ReactNode}>) {
  return (
    // next-themes sets the `dark` class (and `color-scheme`) on <html> before
    // the first paint, from the system preference: the theme tokens in
    // @workspace/ui switch on that class. It changes the attributes React
    // rendered, hence suppressHydrationWarning. There is no theme switch yet,
    // so the site always follows the system.
    <html lang="en" suppressHydrationWarning>
      <body className="font-mono">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
