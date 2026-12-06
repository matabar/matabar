import {describe, expect, test} from 'bun:test';

import {
  createAuth,
  LEGACY_SESSION_COOKIE_NAME,
  sessionCookie,
} from '../../lib/auth/index';
import {NOW, nowSeconds, sessionToken, testKeys} from './helpers';

const {kid, privateKey, keys} = await testKeys();
const auth = createAuth({keys, currentDate: () => NOW});

// What a browser sends to matabar.online after /api/session set the
// host-only cookie.
async function requestTo(url: string, token?: string) {
  const headers = new Headers();
  if (token)
    headers.set('cookie', `other=1; ${sessionCookie(token).split(';')[0]}`);
  return new Request(url, {headers});
}

describe('getUser', () => {
  test.each(['https://matabar.online/', 'https://matabar.online/account'])(
    'returns the user for a request to %s carrying the cookie',
    async url => {
      const user = await auth.getUser(
        await requestTo(url, await sessionToken({privateKey, kid})),
      );
      expect(user?.uid).toBe('uid-123');
      expect(user?.name).toBe('Test Person');
    },
  );

  test('returns null without the cookie', async () => {
    expect(
      await auth.getUser(await requestTo('https://matabar.online/')),
    ).toBeNull();
  });

  test('ignores the old domain-wide cookie, so everyone signs in again once', async () => {
    const token = await sessionToken({privateKey, kid});
    const request = new Request('https://matabar.online/', {
      headers: {cookie: `${LEGACY_SESSION_COOKIE_NAME}=${token}`},
    });
    expect(await auth.getUser(request)).toBeNull();
  });

  test('returns null for an expired cookie', async () => {
    const token = await sessionToken({
      privateKey,
      kid,
      issuedAt: nowSeconds - 99,
      expiresAt: nowSeconds - 10,
    });
    expect(
      await auth.getUser(await requestTo('https://matabar.online/', token)),
    ).toBeNull();
  });
});

describe('requireUser', () => {
  test('returns the user when signed in', async () => {
    const result = await auth.requireUser(
      await requestTo(
        'https://matabar.online/',
        await sessionToken({privateKey, kid}),
      ),
    );
    expect(result).not.toBeInstanceOf(Response);
    expect((result as {uid: string}).uid).toBe('uid-123');
  });

  test('redirects to the login page with the request address as return', async () => {
    const result = await auth.requireUser(
      await requestTo('https://matabar.online/page?q=1'),
    );
    expect(result).toBeInstanceOf(Response);
    const response = result as Response;
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(
      'https://matabar.online/login?return=https%3A%2F%2Fmatabar.online%2Fpage%3Fq%3D1',
    );
  });

  test('returns over HTTPS when TLS ends at a proxy (Cloud Run)', async () => {
    const request = new Request('http://10.0.0.5:8080/page?q=1', {
      headers: {host: 'matabar.online'},
    });
    const response = (await auth.requireUser(request)) as Response;
    expect(response.headers.get('location')).toBe(
      'https://matabar.online/login?return=https%3A%2F%2Fmatabar.online%2Fpage%3Fq%3D1',
    );
  });

  test.each(['https://evil.example/', 'https://app.matabar.online/page'])(
    'never returns to another host (%s)',
    async url => {
      const response = (await auth.requireUser(
        await requestTo(url),
      )) as Response;
      expect(response.headers.get('location')).toBe(
        'https://matabar.online/login?return=https%3A%2F%2Fmatabar.online%2F',
      );
    },
  );
});
