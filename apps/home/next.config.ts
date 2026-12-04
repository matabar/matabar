import path from 'node:path';
import type {NextConfig} from 'next';

// www.matabar.online is served by the same Cloud Run service (a second domain
// mapping) and sent to the apex here, keeping path and query.
const wwwRedirect = {
  source: '/:path*',
  has: [{type: 'host' as const, value: 'www.matabar.online'}],
  destination: 'https://matabar.online/:path*',
  permanent: true,
};

// The Firebase sign-in helper, served from our own domain (Firebase's
// "redirect best practices", option 3): authDomain is matabar.online, so the
// popup and its storage stay first-party and Google shows matabar.online.
// The OAuth redirect URI is https://matabar.online/__/auth/handler.
// /__/firebase/init.json is deliberately not proxied: Next answers 404, so the
// helper always uses the API key the page passes (home-web), never a project
// default key. The proxy forwards the browser's cookies to firebaseapp.com
// (Google); see apps/home/README.md.
const firebaseRewrites = [
  {
    source: '/__/auth/:path*',
    destination: 'https://matabar-online-prod.firebaseapp.com/__/auth/:path*',
  },
];

const nextConfig: NextConfig = {
  // A self-contained server in .next/standalone, run by Bun in the container.
  output: 'standalone',
  // Trace files from the workspace root so the @workspace packages are included.
  outputFileTracingRoot: path.join(import.meta.dirname, '../..'),
  transpilePackages: ['@workspace/ui', '@workspace/auth'],
  // Image optimisation needs sharp (a native module); the page has no images.
  images: {unoptimized: true},
  poweredByHeader: false,
  redirects: async () => [wwwRedirect],
  rewrites: async () => firebaseRewrites,
};

export default nextConfig;
