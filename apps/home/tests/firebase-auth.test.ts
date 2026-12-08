import {afterAll, expect, test} from 'bun:test';
import {initializeApp} from 'firebase/app';
import {CustomProvider, initializeAppCheck} from 'firebase/app-check';
import {
  connectAuthEmulator,
  GoogleAuthProvider,
  inMemoryPersistence,
  signInWithCredential,
} from 'firebase/auth';

import {firebaseAuthLoader} from '../app/(site)/login/firebase-auth';

// Auth talks to a local stand-in for Identity Platform (through the SDK's
// emulator setting), which records the App Check header of every request and
// answers like the real service, so a sign-in completes end to end.

type Seen = {path: string; appCheck: string | null};
const seen: Seen[] = [];

/** An unsigned ID token: the SDK only reads its claims. */
function idToken(): string {
  const now = Math.floor(Date.now() / 1000);
  const part = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  return [
    part({alg: 'none'}),
    part({sub: 'uid-1', user_id: 'uid-1', iat: now, exp: now + 3600}),
    '',
  ].join('.');
}

const identityPlatform = Bun.serve({
  port: 0,
  hostname: '127.0.0.1',
  async fetch(request) {
    const path = new URL(request.url).pathname;
    seen.push({path, appCheck: request.headers.get('X-Firebase-AppCheck')});
    if (path.endsWith('accounts:signInWithIdp')) {
      return Response.json({
        idToken: idToken(),
        refreshToken: 'refresh',
        expiresIn: '3600',
        localId: 'uid-1',
        providerId: 'google.com',
      });
    }
    if (path.endsWith('accounts:lookup')) {
      return Response.json({users: [{localId: 'uid-1'}]});
    }
    return Response.json(
      {error: {code: 400, message: 'UNEXPECTED'}},
      {
        status: 400,
      },
    );
  },
});
afterAll(() => identityPlatform.stop(true));

const config = {
  apiKey: 'test-key',
  authDomain: 'matabar.online',
  projectId: 'test-project',
  appId: '1:1:web:1',
};

let apps = 0;

/** A loader on its own Firebase app, whose Auth uses the stand-in. */
function loader(provider: () => CustomProvider, appName = `test-${++apps}`) {
  const getAuth = firebaseAuthLoader({
    config,
    appCheckProvider: provider,
    auth: {persistence: inMemoryPersistence},
    appName,
  });
  return () => {
    const auth = getAuth();
    if (!auth.emulatorConfig) {
      connectAuthEmulator(auth, `http://127.0.0.1:${identityPlatform.port}`, {
        disableWarnings: true,
      });
    }
    return auth;
  };
}

async function signIn(getAuth: ReturnType<typeof loader>) {
  seen.length = 0;
  const {user} = await signInWithCredential(
    getAuth(),
    GoogleAuthProvider.credential('google-id-token'),
  );
  return user;
}

test('App Check starts once, and Identity Platform requests carry its token', async () => {
  let providers = 0;
  const getAuth = loader(() => {
    providers++;
    return new CustomProvider({
      getToken: async () => ({
        token: 'app-check-token',
        expireTimeMillis: Date.now() + 3_600_000,
      }),
    });
  });
  expect(getAuth()).toBe(getAuth());
  expect(providers).toBe(1);

  expect((await signIn(getAuth)).uid).toBe('uid-1');
  expect(seen.map(s => s.path.split('/').pop())).toEqual([
    'accounts:signInWithIdp',
    'accounts:lookup',
  ]);
  for (const request of seen) expect(request.appCheck).toBe('app-check-token');
});

test('a failed App Check token leaves the decision to Identity Platform', async () => {
  const getAuth = loader(
    () =>
      new CustomProvider({
        getToken: async () => {
          throw new Error('reCAPTCHA unavailable');
        },
      }),
  );
  expect((await signIn(getAuth)).uid).toBe('uid-1');
  expect(seen.length).toBeGreaterThan(0);
  // The SDK sends a placeholder instead of a token; the fake accepts it, while
  // the enforcing Identity Platform rejects it (#380).
  for (const request of seen) {
    expect(request.appCheck).not.toBe('app-check-token');
  }
});

test('App Check that cannot start leaves sign-in working', async () => {
  const name = 'app-check-already-started';
  const app = initializeApp(config, name);
  const token = async () => ({token: 'other', expireTimeMillis: 0});
  initializeAppCheck(app, {
    provider: new CustomProvider({getToken: token}),
    isTokenAutoRefreshEnabled: false,
  });
  // A second start with other options throws inside the loader.
  const getAuth = loader(() => new CustomProvider({getToken: token}), name);
  expect((await signIn(getAuth)).uid).toBe('uid-1');
});
