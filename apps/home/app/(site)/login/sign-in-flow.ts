// The steps of Google sign-in on /login, independent of React and of the
// Firebase SDK so the tests can drive them with fakes (#192). sign-in.tsx
// wires them to Firebase and to the page.
//
// Sign-in starts in a pop-up. When the pop-up cannot be used (blocked, as in
// many in-app browsers, or closed early), or while it is still pending after a
// short grace period (the SDK reports a closed pop-up only after about 10
// seconds), the page offers "Continue in this tab": a full-page redirect
// through the same first-party helper at /__/auth/handler, which comes back to
// this same /login address. The `return` address therefore travels in the page
// URL and is checked again by the server (`safeReturnUrl`) when the page
// renders; nothing here ever reads it from anywhere else.

/** What the page shows after a failure. */
export type SignInFailure = {
  /** The text of the polite status line. */
  message: string;
  /** Whether to show the "Continue in this tab" button. */
  offerRedirect: boolean;
};

/** What the flow needs from the browser and from the Firebase SDK. */
export type SignInDeps = {
  /** Signs in with the pop-up and returns the ID token. */
  popup(): Promise<string>;
  /** Starts the full-page redirect to Google; the page unloads. */
  redirect(): Promise<void>;
  /** The ID token from a redirect that just came back, or null. */
  redirectResult(): Promise<string | null>;
  /** Exchanges the ID token for the session cookie (POST /api/session). */
  exchange(idToken: string): Promise<void>;
  /** Leaves the page for the checked return address. */
  navigate(url: string): void;
  /** Tab-scoped storage for the redirect marker; null when unavailable. */
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
};

/**
 * The sessionStorage key set just before the redirect, so that the page that
 * comes back shows "Signing in…" while the SDK reads the result. It holds no
 * data: the result itself is kept by the SDK, in this tab only.
 */
export const REDIRECT_MARKER = 'matabar:sign-in-redirect';

/** Thrown by `exchange` when /api/session refuses the token. */
export class SessionExchangeError extends Error {
  override name = 'SessionExchangeError';
}

const RETRY = 'Sign-in did not work. Please try again.';

/** The status line and button for a failed pop-up sign-in. */
export function popupFailure(error: unknown): SignInFailure {
  if (error instanceof SessionExchangeError) {
    // Google sign-in worked; a redirect would end at the same refusal.
    return {message: RETRY, offerRedirect: false};
  }
  switch (errorCode(error)) {
    case 'auth/popup-blocked':
      return {
        message:
          'The sign-in window was blocked. Continue in this tab instead, or allow pop-ups for this site and try again.',
        offerRedirect: true,
      };
    case 'auth/operation-not-supported-in-this-environment':
      return {
        message:
          'This browser cannot open the sign-in window. Continue in this tab instead.',
        offerRedirect: true,
      };
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      // In-app browsers often close the pop-up themselves, so offer the tab.
      return {
        message:
          'Sign-in was cancelled. If the sign-in window did not work, continue in this tab.',
        offerRedirect: true,
      };
    default:
      return {message: RETRY, offerRedirect: true};
  }
}

/** The status line for a failed redirect sign-in: retrying is all that is left. */
export function redirectFailure(error: unknown): SignInFailure {
  return {
    message:
      errorCode(error) === 'auth/web-storage-unsupported'
        ? 'This browser blocks the storage sign-in needs in this tab. Open matabar.online in your main browser and try again.'
        : RETRY,
    offerRedirect: false,
  };
}

/**
 * How long the pop-up may be pending before the page offers "Continue in this
 * tab". The SDK reports a closed pop-up only after about 10 seconds on desktop
 * (up to about 18 on mobile), so the page does not wait for it; the short grace
 * period keeps the button from flashing for a pop-up sign-in that finishes
 * within a normal click-through.
 */
export const OFFER_REDIRECT_AFTER_MS = 1500;

/** Hooks of the pop-up flow that belong to the page. */
export type PopupFlowOptions = {
  /** Called once when the pop-up is still pending after the grace period. */
  onOfferRedirect?: () => void;
  /**
   * Called when the pop-up has signed in and the token exchange begins; the
   * page then withdraws "Continue in this tab" so no second flow can start.
   */
  onPopupResolved?: () => void;
  /** Grace period in milliseconds; defaults to `OFFER_REDIRECT_AFTER_MS`. */
  graceMs?: number;
  /**
   * Whether "Continue in this tab" has been chosen. Once it is, a late pop-up
   * result or error is ignored: no token exchange, no navigation, no message.
   */
  superseded?: () => boolean;
};

/**
 * "Continue with Google": the pop-up, then the session cookie, then `returnTo`.
 * Resolves to null once it has navigated (or when the redirect took over), or
 * to what the page should show.
 */
export async function signInWithPopupFlow(
  deps: SignInDeps,
  returnTo: string,
  options: PopupFlowOptions = {},
): Promise<SignInFailure | null> {
  const {
    onOfferRedirect,
    onPopupResolved,
    graceMs = OFFER_REDIRECT_AFTER_MS,
    superseded = () => false,
  } = options;
  const timer = onOfferRedirect
    ? setTimeout(() => {
        if (!superseded()) onOfferRedirect();
      }, graceMs)
    : undefined;
  try {
    const idToken = await deps.popup();
    if (superseded()) return null;
    onPopupResolved?.();
    await finish(deps, idToken, returnTo);
    return null;
  } catch (error) {
    return superseded() ? null : popupFailure(error);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * "Continue in this tab": marks the tab and redirects to Google. Resolves only
 * if the redirect could not start (the page unloads otherwise).
 */
export async function continueInThisTab(
  deps: SignInDeps,
): Promise<SignInFailure> {
  safely(() => deps.storage?.setItem(REDIRECT_MARKER, '1'));
  try {
    await deps.redirect();
  } catch (error) {
    safely(() => deps.storage?.removeItem(REDIRECT_MARKER));
    return redirectFailure(error);
  }
  // signInWithRedirect never resolves in a browser; if it ever does, the page
  // stayed here and the visitor can try again.
  safely(() => deps.storage?.removeItem(REDIRECT_MARKER));
  return redirectFailure(null);
}

/** Whether this page load is the return from "Continue in this tab". */
export function isReturningFromRedirect(deps: SignInDeps): boolean {
  return safely(() => deps.storage?.getItem(REDIRECT_MARKER) === '1') ?? false;
}

/**
 * Runs on every load of /login: finishes a redirect sign-in that came back,
 * calling `onReturning` first when the tab carries the redirect mark.
 * Resolves to 'none' when there was nothing to finish, null once it has
 * navigated, or to what the page should show.
 */
export async function finishRedirectFlow(
  deps: SignInDeps,
  returnTo: string,
  onReturning: () => void = () => {},
): Promise<SignInFailure | null | 'none'> {
  const returning = isReturningFromRedirect(deps);
  safely(() => deps.storage?.removeItem(REDIRECT_MARKER));
  if (returning) onReturning();
  try {
    const idToken = await deps.redirectResult();
    if (idToken === null) {
      // Back from Google without signing in (the back button), or no redirect.
      return returning
        ? {message: 'Sign-in was cancelled.', offerRedirect: true}
        : 'none';
    }
    await finish(deps, idToken, returnTo);
    return null;
  } catch (error) {
    return redirectFailure(error);
  }
}

async function finish(
  deps: SignInDeps,
  idToken: string,
  returnTo: string,
): Promise<void> {
  await deps.exchange(idToken);
  deps.navigate(returnTo);
}

function errorCode(error: unknown): string | undefined {
  const code = (error as {code?: unknown} | null)?.code;
  return typeof code === 'string' ? code : undefined;
}

/** Storage can throw (blocked or full); the marker is only a hint. */
function safely<T>(action: () => T): T | undefined {
  try {
    return action();
  } catch {
    return undefined;
  }
}
