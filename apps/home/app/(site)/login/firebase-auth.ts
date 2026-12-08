// Starts the Firebase SDK for the sign-in page: the app, App Check, then Auth
// (#379). sign-in.tsx passes the browser's pieces (the reCAPTCHA Enterprise
// provider, the popup resolver); the tests pass fakes and a stubbed fetch.
//
// Identity Platform enforces App Check (#380), and it, not this file, decides:
// nothing here stops sign-in itself. If App Check cannot start, Auth starts
// without it; if a token cannot be fetched, the Auth SDK logs a warning and
// sends its request with a placeholder token. Identity Platform rejects both,
// and the page shows its sign-in error.

import {getApps, initializeApp, type FirebaseOptions} from 'firebase/app';
import {initializeAppCheck, type AppCheckOptions} from 'firebase/app-check';
import {initializeAuth, type Auth, type Dependencies} from 'firebase/auth';

/** What the page needs to start Firebase. */
export type FirebaseAuthOptions = {
  /** The public Firebase configuration (`lib/firebase-config.ts`). */
  config: FirebaseOptions;
  /** Creates the App Check provider; called at most once. */
  appCheckProvider: () => AppCheckOptions['provider'];
  /** Persistence and popup resolver for `initializeAuth`. */
  auth: Dependencies;
  /** The Firebase app name; the default app unless a test needs its own. */
  appName?: string;
};

/**
 * Returns a getter that starts Firebase on its first call and returns the same
 * Auth instance on every later one. App Check is initialized before Auth, so
 * Auth finds it and sends an `X-Firebase-AppCheck` header with its Identity
 * Platform requests (popup and redirect flows alike).
 */
export function firebaseAuthLoader(options: FirebaseAuthOptions): () => Auth {
  let auth: Auth | undefined;
  return () => {
    if (auth) return auth;
    const name = options.appName ?? '[DEFAULT]';
    const app =
      getApps().find(existing => existing.name === name) ??
      initializeApp(options.config, name);
    try {
      initializeAppCheck(app, {
        provider: options.appCheckProvider(),
        isTokenAutoRefreshEnabled: true,
      });
    } catch {
      // Already started with other options (a hot reload under next dev;
      // Auth still finds it), or unable to start, in which case Auth starts
      // without App Check and Identity Platform rejects its requests.
    }
    auth = initializeAuth(app, options.auth);
    return auth;
  };
}
