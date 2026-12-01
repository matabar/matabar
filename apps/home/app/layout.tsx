import type { Metadata, Viewport } from "next"

import "./globals.css"

const icon =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%230b0f0c'/%3E%3Ctext x='16' y='21' font-family='monospace' font-size='15' font-weight='700' fill='%2340d97a' text-anchor='middle'%3E%3E_%3C/text%3E%3C/svg%3E"

export const metadata: Metadata = {
  title: "matabar.online",
  description: "matabar.online",
  icons: { icon },
  openGraph: {
    title: "matabar.online",
    type: "website",
    url: "https://matabar.online/",
  },
}

export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f6f3" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0f0c" },
  ],
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="font-mono">{children}</body>
    </html>
  )
}
