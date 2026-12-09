'use client';

import {Alert, AlertDescription} from '@/components/ui/alert';
import {Button} from '@/components/ui/button';
import {ReCaptchaEnterpriseProvider} from 'firebase/app-check';
import {
  browserPopupRedirectResolver,
  getRedirectResult,
  GoogleAuthProvider,
  inMemoryPersistence,
  signInWithPopup,
  signInWithRedirect,
  type Auth,
  type User,
  signOut,
} from 'firebase/auth';
import {useEffect, useRef, useState} from 'react';

import {Muted} from '@/app/_components/typography';
import {firebaseConfig, recaptchaSiteKey} from '@/lib/firebase-config';
import {firebaseAuthLoader} from './firebase-auth';
import {
  continueInThisTab,
  finishRedirectFlow,
  SessionExchangeError,
  signInWithPopupFlow,
  type SignInDeps,
  type SignInFailure,
} from './sign-in-flow';

/**
 * Created on first use, once per page load, after App Check with reCAPTCHA
 * Enterprise (#379, enforced by #380; see `firebase-auth.ts`). The signed-in
 * user is kept in memory only; a redirect sign-in keeps its pending result in
 * this tab's sessionStorage (first-party, through the helper on matabar.online)
 * until the page that comes back reads it.
 */
const getFirebaseAuth = firebaseAuthLoader({
  config: firebaseConfig,
  appCheckProvider: () => new ReCaptchaEnterpriseProvider(recaptchaSiteKey),
  auth: {
    persistence: inMemoryPersistence,
    popupRedirectResolver: browserPopupRedirectResolver,
  },
});

/** The ID token of a fresh sign-in, after which the SDK forgets the user. */
async function takeIdToken(auth: Auth, user: User): Promise<string> {
  const idToken = await user.getIdToken();
  await signOut(auth);
  return idToken;
}

function browserDeps(): SignInDeps {
  const auth = getFirebaseAuth();
  let storage: SignInDeps['storage'] = null;
  try {
    storage = window.sessionStorage;
  } catch {
    // Storage blocked: the redirect marker is only a hint.
  }
  return {
    async popup() {
      const {user} = await signInWithPopup(auth, new GoogleAuthProvider());
      return takeIdToken(auth, user);
    },
    redirect: () => signInWithRedirect(auth, new GoogleAuthProvider()),
    async redirectResult() {
      const result = await getRedirectResult(auth);
      return result ? takeIdToken(auth, result.user) : null;
    },
    async exchange(idToken) {
      const response = await fetch('/api/session', {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({idToken}),
      });
      if (!response.ok) throw new SessionExchangeError(await response.text());
    },
    navigate: url => window.location.assign(url),
    storage,
  };
}

type State =
  | {kind: 'idle'}
  // `offerRedirect`: the pop-up is still pending after the grace period.
  | {kind: 'busy'; offerRedirect?: boolean}
  | {kind: 'redirecting'}
  | ({kind: 'error'} & SignInFailure);

/**
 * Google sign-in, in a pop-up first and in this tab as the fallback (#192).
 * The SDK keeps nothing in the browser beyond a pending redirect: its ID token
 * is exchanged once for the session cookie, then dropped. The cookie is the
 * only sign-in state. The steps are in `sign-in-flow.ts`.
 */
export function SignIn({returnTo}: {returnTo: string}) {
  const [state, setState] = useState<State>({kind: 'idle'});
  // Set once "Continue in this tab" starts, so a late pop-up result is ignored.
  const redirecting = useRef(false);

  // Create the SDK before the click: on Safari, iOS and mobile browsers it then
  // preloads its helper iframe, so the popup opens within the click's user
  // activation instead of being blocked. Then finish a redirect sign-in that
  // came back to this page, if any.
  useEffect(() => {
    void finishRedirectFlow(browserDeps(), returnTo, () =>
      setState({kind: 'busy'}),
    ).then(outcome => {
      if (outcome !== 'none' && outcome !== null) {
        setState({kind: 'error', ...outcome});
      }
    });
  }, [returnTo]);

  async function signIn() {
    redirecting.current = false;
    setState({kind: 'busy'});
    const failure = await signInWithPopupFlow(browserDeps(), returnTo, {
      onOfferRedirect: () => setState({kind: 'busy', offerRedirect: true}),
      onPopupResolved: () => setState({kind: 'busy'}),
      superseded: () => redirecting.current,
    });
    if (failure) setState({kind: 'error', ...failure});
  }

  async function signInHere() {
    redirecting.current = true;
    setState({kind: 'redirecting'});
    setState({kind: 'error', ...(await continueInThisTab(browserDeps()))});
  }

  const busy = state.kind === 'busy' || state.kind === 'redirecting';
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <Button size="lg" onClick={signIn} disabled={busy}>
          {busy ? 'Signing in…' : 'Continue with Google'}
        </Button>
        {state.kind === 'error' && state.offerRedirect ? (
          <Button size="lg" variant="outline" onClick={signInHere}>
            Continue in this tab
          </Button>
        ) : null}
      </div>
      {state.kind === 'busy' && state.offerRedirect ? (
        <div className="flex flex-wrap items-center gap-1">
          <Muted>Popup didn&apos;t open?</Muted>
          <Button variant="link" onClick={signInHere}>
            Continue in this tab
          </Button>
        </div>
      ) : null}
      <div role="status" aria-live="polite">
        {state.kind === 'error' ? (
          <Alert variant="destructive" role="none">
            <AlertDescription>{state.message}</AlertDescription>
          </Alert>
        ) : null}
      </div>
    </div>
  );
}
