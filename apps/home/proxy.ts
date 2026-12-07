import {type NextRequest, NextResponse} from 'next/server';

import {createNonce, NONCE_HEADER, policyFor} from './lib/security-headers';

// The enforced Content Security Policy of every response but those the matcher
// below skips (#200), with a fresh nonce per request. Next.js reads the nonce from the request's
// Content-Security-Policy header and puts it on its own scripts while it
// renders; the root layout reads x-nonce for the theme script. Every page is
// rendered per request (the root layout reads the request headers), so no
// prerendered page is served with a nonce it does not carry. The other
// security headers are static and set in next.config.ts. See
// lib/security-headers.ts and docs/apps/home.md, "Security headers".

/** Sets the policy on the request (for rendering) and on the response. */
export function proxy(request: NextRequest): NextResponse {
  const nonce = createNonce();
  const policy = policyFor(request.nextUrl.pathname, nonce, {
    dev: process.env.NODE_ENV === 'development',
  });
  const headers = new Headers(request.headers);
  headers.set(NONCE_HEADER, nonce);
  headers.set('Content-Security-Policy', policy);
  const response = NextResponse.next({request: {headers}});
  response.headers.set('Content-Security-Policy', policy);
  return response;
}

export const config = {
  // Everything but the build's static files, which run no policy of their own,
  // and the Firebase helper under /__/auth/, which /login frames and which
  // keeps Firebase's headers (SECURITY_HEADERS_SOURCE in next.config.ts).
  matcher: ['/((?!_next/static/|__/auth/).*)'],
};
