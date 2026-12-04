'use client';

import {Button} from '@workspace/ui/components/button';
import {getApps, initializeApp} from 'firebase/app';
import {
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  inMemoryPersistence,
  initializeAuth,
  signInWithPopup,
  type Auth,
  signOut,
} from 'firebase/auth';
import {useEffect, useState} from 'react';

import {firebaseConfig} from '../../lib/firebase-config';

let firebaseAuth: Auth | undefined;

/** Created on first use, once per page load; it keeps nothing in the browser. */
function getFirebaseAuth(): Auth {
  firebaseAuth ??= initializeAuth(
    getApps()[0] ?? initializeApp(firebaseConfig),
    {
      persistence: inMemoryPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    },
  );
  return firebaseAuth;
}

type State = {kind: 'idle'} | {kind: 'busy'} | {kind: 'error'; message: string};

/**
 * Google sign-in in a popup. The SDK keeps nothing in the browser (in-memory
 * persistence): its ID token is exchanged once for the session cookie, then
 * dropped. The cookie is the only sign-in state.
 */
export function SignIn({returnTo}: {returnTo: string}) {
  const [state, setState] = useState<State>({kind: 'idle'});

  // Create the SDK before the click: on Safari, iOS and mobile browsers it then
  // preloads its helper iframe, so the popup opens within the click's user
  // activation instead of being blocked.
  useEffect(() => {
    getFirebaseAuth();
  }, []);

  async function signIn() {
    setState({kind: 'busy'});
    try {
      const auth = getFirebaseAuth();
      const {user} = await signInWithPopup(auth, new GoogleAuthProvider());
      const idToken = await user.getIdToken();
      await signOut(auth);
      const response = await fetch('/api/session', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({idToken}),
      });
      if (!response.ok) throw new Error(await response.text());
      window.location.assign(returnTo);
    } catch (error) {
      const code = (error as {code?: string}).code;
      const message =
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request'
          ? 'Sign-in was cancelled.'
          : code === 'auth/popup-blocked'
            ? 'The sign-in window was blocked. Allow pop-ups for this site and try again.'
            : 'Sign-in did not work. Please try again.';
      setState({kind: 'error', message});
    }
  }

  return (
    <div className="space-y-4">
      <Button size="lg" onClick={signIn} disabled={state.kind === 'busy'}>
        {state.kind === 'busy' ? 'Signing in…' : 'Continue with Google'}
      </Button>
      <p role="status" aria-live="polite" className="text-sm">
        {state.kind === 'error' ? state.message : null}
      </p>
    </div>
  );
}
