import {expect, test} from 'bun:test';

import {
  continueInThisTab,
  finishRedirectFlow,
  isReturningFromRedirect,
  popupFailure,
  REDIRECT_MARKER,
  redirectFailure,
  SessionExchangeError,
  signInWithPopupFlow,
  type SignInDeps,
} from '../app/(site)/login/sign-in-flow';

const RETURN = 'https://matabar.online/account';

function authError(code: string): Error & {code: string} {
  return Object.assign(new Error(code), {code});
}

/** Fakes for every dependency; `calls` records what the flow did, in order. */
function fakeDeps(overrides: Partial<SignInDeps> = {}) {
  const calls: string[] = [];
  const store = new Map<string, string>();
  const deps: SignInDeps = {
    popup: async () => {
      calls.push('popup');
      return 'popup-token';
    },
    redirect: async () => {
      calls.push('redirect');
      return new Promise<void>(() => {});
    },
    redirectResult: async () => {
      calls.push('redirectResult');
      return null;
    },
    exchange: async idToken => {
      calls.push(`exchange:${idToken}`);
    },
    navigate: url => {
      calls.push(`navigate:${url}`);
    },
    storage: {
      getItem: key => store.get(key) ?? null,
      setItem: (key, value) => void store.set(key, value),
      removeItem: key => void store.delete(key),
    },
    ...overrides,
  };
  return {deps, calls, store};
}

test('the pop-up signs in, sets the cookie and goes to the return address', async () => {
  const {deps, calls} = fakeDeps();
  expect(await signInWithPopupFlow(deps, RETURN)).toBeNull();
  expect(calls).toEqual([
    'popup',
    'exchange:popup-token',
    `navigate:${RETURN}`,
  ]);
});

test('a blocked pop-up offers "Continue in this tab" and never redirects by itself', async () => {
  const {deps, calls} = fakeDeps({
    popup: () => Promise.reject(authError('auth/popup-blocked')),
  });
  const failure = await signInWithPopupFlow(deps, RETURN);
  expect(failure?.offerRedirect).toBe(true);
  expect(failure?.message).toContain('blocked');
  expect(failure?.message).toContain('Continue in this tab');
  expect(calls).toEqual([]);
});

test('every pop-up failure offers the tab, except a refused session', () => {
  for (const code of [
    'auth/popup-blocked',
    'auth/operation-not-supported-in-this-environment',
    'auth/popup-closed-by-user',
    'auth/cancelled-popup-request',
    'auth/network-request-failed',
  ]) {
    expect(popupFailure(authError(code)).offerRedirect).toBe(true);
  }
  expect(popupFailure(new Error('no code')).offerRedirect).toBe(true);
  expect(popupFailure(new SessionExchangeError('401')).offerRedirect).toBe(
    false,
  );
});

test('a refused session never navigates', async () => {
  const {deps, calls} = fakeDeps({
    exchange: () => Promise.reject(new SessionExchangeError('401')),
  });
  const failure = await signInWithPopupFlow(deps, RETURN);
  expect(failure).toEqual({
    message: 'Sign-in did not work. Please try again.',
    offerRedirect: false,
  });
  expect(calls.some(call => call.startsWith('navigate:'))).toBe(false);
});

test('"Continue in this tab" marks the tab, then redirects', async () => {
  const {deps, calls, store} = fakeDeps();
  void continueInThisTab(deps);
  await Promise.resolve();
  expect(store.get(REDIRECT_MARKER)).toBe('1');
  expect(calls).toEqual(['redirect']);
});

test('a redirect that cannot start clears the mark and says so', async () => {
  const {deps, store} = fakeDeps({
    redirect: () => Promise.reject(authError('auth/internal-error')),
  });
  expect(await continueInThisTab(deps)).toEqual({
    message: 'Sign-in did not work. Please try again.',
    offerRedirect: false,
  });
  expect(store.has(REDIRECT_MARKER)).toBe(false);
});

test('the page that comes back finishes the sign-in at the return address', async () => {
  const {deps, calls, store} = fakeDeps({
    redirectResult: async () => 'redirect-token',
  });
  store.set(REDIRECT_MARKER, '1');
  expect(isReturningFromRedirect(deps)).toBe(true);
  expect(
    await finishRedirectFlow(deps, RETURN, () => calls.push('returning')),
  ).toBeNull();
  expect(calls).toEqual([
    'returning',
    'exchange:redirect-token',
    `navigate:${RETURN}`,
  ]);
  expect(store.has(REDIRECT_MARKER)).toBe(false);
});

test('a plain visit finds no redirect and changes nothing', async () => {
  const {deps, calls} = fakeDeps();
  expect(isReturningFromRedirect(deps)).toBe(false);
  expect(
    await finishRedirectFlow(deps, RETURN, () => calls.push('returning')),
  ).toBe('none');
  expect(calls).toEqual(['redirectResult']);
});

test('coming back without signing in says it was cancelled', async () => {
  const {deps, store} = fakeDeps();
  store.set(REDIRECT_MARKER, '1');
  expect(await finishRedirectFlow(deps, RETURN)).toEqual({
    message: 'Sign-in was cancelled.',
    offerRedirect: true,
  });
});

test('a failed redirect result shows an error and never navigates', async () => {
  const {deps, calls, store} = fakeDeps({
    redirectResult: () =>
      Promise.reject(authError('auth/web-storage-unsupported')),
  });
  store.set(REDIRECT_MARKER, '1');
  const failure = await finishRedirectFlow(deps, RETURN);
  expect(failure).toEqual(
    redirectFailure(authError('auth/web-storage-unsupported')),
  );
  expect(failure).not.toBe('none');
  expect(calls.some(call => call.startsWith('navigate:'))).toBe(false);
});

test('blocked storage does not stop either flow', async () => {
  const throwing = {
    getItem: () => {
      throw new Error('SecurityError');
    },
    setItem: () => {
      throw new Error('SecurityError');
    },
    removeItem: () => {
      throw new Error('SecurityError');
    },
  };
  const {deps, calls} = fakeDeps({
    storage: throwing,
    redirectResult: async () => 'redirect-token',
  });
  expect(isReturningFromRedirect(deps)).toBe(false);
  expect(await finishRedirectFlow(deps, RETURN)).toBeNull();
  void continueInThisTab(deps);
  await Promise.resolve();
  expect(calls).toEqual([
    'exchange:redirect-token',
    `navigate:${RETURN}`,
    'redirect',
  ]);
});

/** A pop-up that stays pending until the test settles it. */
function pendingPopup() {
  let resolve!: (token: string) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<string>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return {popup: () => promise, resolve, reject};
}

const sleep = (ms: number) => new Promise(done => setTimeout(done, ms));

test('the tab is offered while the pop-up is still pending', async () => {
  const pending = pendingPopup();
  const {deps} = fakeDeps({popup: pending.popup});
  let offered = 0;
  const flow = signInWithPopupFlow(deps, RETURN, {
    graceMs: 5,
    onOfferRedirect: () => offered++,
  });
  expect(offered).toBe(0);
  await sleep(30);
  expect(offered).toBe(1);
  pending.resolve('late-token');
  expect(await flow).toBeNull();
});

test('a pop-up that finishes within the grace period never offers the tab', async () => {
  const {deps, calls} = fakeDeps();
  let offered = 0;
  await signInWithPopupFlow(deps, RETURN, {
    graceMs: 20,
    onOfferRedirect: () => offered++,
  });
  await sleep(40);
  expect(offered).toBe(0);
  expect(calls).toContain(`navigate:${RETURN}`);
});

test('switching while the pop-up is pending starts the redirect once', async () => {
  const pending = pendingPopup();
  const {deps, calls, store} = fakeDeps({popup: pending.popup});
  let switched = false;
  const flow = signInWithPopupFlow(deps, RETURN, {
    graceMs: 1000,
    onOfferRedirect: () => {},
    superseded: () => switched,
  });
  switched = true;
  void continueInThisTab(deps);
  await Promise.resolve();
  expect(calls).toEqual(['redirect']);
  expect(store.get(REDIRECT_MARKER)).toBe('1');
  pending.reject(authError('auth/popup-closed-by-user'));
  expect(await flow).toBeNull();
});

test('a late pop-up success after switching exchanges and navigates nothing', async () => {
  const pending = pendingPopup();
  const {deps, calls} = fakeDeps({popup: pending.popup});
  let switched = false;
  const flow = signInWithPopupFlow(deps, RETURN, {
    superseded: () => switched,
  });
  switched = true;
  pending.resolve('late-token');
  expect(await flow).toBeNull();
  expect(calls).toEqual([]);
});

test('an error before switching still shows its message', async () => {
  const {deps} = fakeDeps({
    popup: () => Promise.reject(authError('auth/popup-blocked')),
  });
  const failure = await signInWithPopupFlow(deps, RETURN, {
    superseded: () => false,
  });
  expect(failure?.message).toContain('blocked');
});

test('a pop-up that signs in tells the page before the exchange starts', async () => {
  const pending = pendingPopup();
  const {deps, calls} = fakeDeps({popup: pending.popup});
  const flow = signInWithPopupFlow(deps, RETURN, {
    onPopupResolved: () => calls.push('resolved'),
  });
  pending.resolve('token');
  await flow;
  expect(calls).toEqual(['resolved', 'exchange:token', `navigate:${RETURN}`]);
});
