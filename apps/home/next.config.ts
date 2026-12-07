import path from 'node:path';
import {createMDX} from 'fumadocs-mdx/next';
import type {NextConfig} from 'next';

import {
  LOGIN_PATH,
  loginDirectives,
  PHOTO_PATH,
  photoHeaders,
  SECURITY_HEADERS_SOURCE,
  securityHeaders,
} from './lib/security-headers';

// www.matabar.online is served by the same Cloud Run service (a second domain
// mapping) and sent to the apex here, keeping path and query.
const wwwRedirect = {
  source: '/:path*',
  has: [{type: 'host' as const, value: 'www.matabar.online'}],
  destination: 'https://matabar.online/:path*',
  permanent: true,
};

// "Register" is a likely guess; there is one sign-in page for both (#185).
const registerRedirect = {
  source: '/register',
  destination: '/login',
  permanent: false,
};

// The Firebase sign-in helper, served from our own domain (Firebase's
// "redirect best practices", option 3): authDomain is matabar.online, so the
// popup and its storage stay first-party and Google shows matabar.online.
// The OAuth redirect URI is https://matabar.online/__/auth/handler.
// /__/firebase/init.json is deliberately not proxied: Next answers 404, so the
// helper always uses the API key the page passes (home-web), never a project
// default key. The proxy forwards the browser's cookies to firebaseapp.com
// (Google); see docs/apps/home.md.
const firebaseRewrites = [
  {
    source: '/__/auth/:path*',
    destination: 'https://matabar-online-prod.firebaseapp.com/__/auth/:path*',
  },
];

// HSTS, CSP (report-only, with framing enforced), Referrer-Policy and
// Permissions-Policy on every response except the Firebase helper; see
// lib/security-headers.ts and docs/apps/home.md, "Security headers".
const dev = process.env.NODE_ENV === 'development';
const securityHeaderRules = [
  {source: SECURITY_HEADERS_SOURCE, headers: securityHeaders({dev})},
  // The sign-in page adds App Check and reCAPTCHA Enterprise (#379).
  {
    source: LOGIN_PATH,
    headers: securityHeaders({dev, extra: loginDirectives}),
  },
  // The profile photo's own enforced policy, `default-src 'none'`.
  {source: PHOTO_PATH, headers: photoHeaders()},
];

const nextConfig: NextConfig = {
  // A self-contained server in .next/standalone, run by Bun in the container.
  output: 'standalone',
  // Trace files from the workspace root, where Bun installs the dependencies.
  outputFileTracingRoot: path.join(import.meta.dirname, '../..'),
  // No Next.js image optimisation: the pages have no images to optimise.
  // lib/photos uses sharp itself (docs/apps/home.md, "Profile photos").
  images: {unoptimized: true},
  // Loaded from node_modules at run time instead of bundled: bundled, the
  // Firestore client's REST mode fails to encode writes ("toProto3JSON").
  serverExternalPackages: ['@google-cloud/firestore'],
  poweredByHeader: false,
  // The build does not type-check: `home:typecheck` (the `typecheck` job, which
  // `ci` requires) is the one place `tsc` runs, so the `build` job, the image
  // build and the deploy do not repeat it.
  typescript: {ignoreBuildErrors: true},
  headers: async () => securityHeaderRules,
  redirects: async () => [wwwRedirect, registerRedirect],
  rewrites: async () => firebaseRewrites,
};

// Fumadocs MDX compiles the docs/ Markdown for the /docs pages (see
// source.config.ts) and writes its generated index to .source/.
const withMDX = createMDX();

export default withMDX(nextConfig);
