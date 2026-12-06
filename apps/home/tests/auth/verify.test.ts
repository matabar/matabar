import {describe, expect, test} from 'bun:test';

import {verifySessionCookie} from '../../lib/auth/verify';
import {NOW, nowSeconds, projectId, sessionToken, testKeys} from './helpers';

const {kid, privateKey, keys} = await testKeys();
const options = {projectId, keys, currentDate: () => NOW};

describe('verifySessionCookie', () => {
  test('returns the user for a valid cookie', async () => {
    const user = await verifySessionCookie(
      await sessionToken({privateKey, kid}),
      options,
    );
    expect(user).toEqual({
      uid: 'uid-123',
      email: 'person@example.com',
      emailVerified: true,
      name: 'Test Person',
      picture: 'https://example.com/p.png',
      authTime: nowSeconds - 120,
      issuedAt: nowSeconds - 60,
      expiresAt: nowSeconds + 14 * 24 * 3600,
    });
  });

  test('returns null for a missing or empty cookie', async () => {
    expect(await verifySessionCookie(undefined, options)).toBeNull();
    expect(await verifySessionCookie('', options)).toBeNull();
  });

  test('returns null for a malformed cookie', async () => {
    expect(await verifySessionCookie('not-a-jwt', options)).toBeNull();
    expect(await verifySessionCookie('a.b.c', options)).toBeNull();
  });

  test('returns null for an expired cookie', async () => {
    const token = await sessionToken({
      privateKey,
      kid,
      issuedAt: nowSeconds - 3600,
      expiresAt: nowSeconds - 10,
    });
    expect(await verifySessionCookie(token, options)).toBeNull();
  });

  test('returns null for a tampered payload', async () => {
    const token = await sessionToken({privateKey, kid});
    const [header, payload, signature] = token.split('.');
    const claims = JSON.parse(
      Buffer.from(payload ?? '', 'base64url').toString(),
    );
    claims.sub = 'someone-else';
    const forged = Buffer.from(JSON.stringify(claims)).toString('base64url');
    expect(
      await verifySessionCookie(`${header}.${forged}.${signature}`, options),
    ).toBeNull();
  });

  test('returns null for a cookie signed by another key', async () => {
    const other = await testKeys(kid);
    const token = await sessionToken({privateKey: other.privateKey, kid});
    expect(await verifySessionCookie(token, options)).toBeNull();
  });

  test('returns null for an unknown key id', async () => {
    const token = await sessionToken({privateKey, kid: 'rotated-away'});
    expect(await verifySessionCookie(token, options)).toBeNull();
  });

  test('returns null for an unsigned token', async () => {
    const encode = (value: object) =>
      Buffer.from(JSON.stringify(value)).toString('base64url');
    const token = `${encode({alg: 'none', kid})}.${encode({
      iss: `https://session.firebase.google.com/${projectId}`,
      aud: projectId,
      sub: 'uid-123',
      iat: nowSeconds - 60,
      exp: nowSeconds + 60,
      auth_time: nowSeconds - 60,
    })}.`;
    expect(await verifySessionCookie(token, options)).toBeNull();
  });

  test('returns null for an ID token (not a session cookie)', async () => {
    const token = await sessionToken({
      privateKey,
      kid,
      issuer: `https://securetoken.google.com/${projectId}`,
    });
    expect(await verifySessionCookie(token, options)).toBeNull();
  });

  test("returns null for another project's cookie", async () => {
    const token = await sessionToken({
      privateKey,
      kid,
      issuer: 'https://session.firebase.google.com/other-project',
      audience: 'other-project',
    });
    expect(await verifySessionCookie(token, options)).toBeNull();
  });

  test('returns null without a subject, or with an auth time in the future', async () => {
    expect(
      await verifySessionCookie(
        await sessionToken({privateKey, kid, subject: ''}),
        options,
      ),
    ).toBeNull();
    const future = await sessionToken({
      privateKey,
      kid,
      claims: {auth_time: nowSeconds + 600},
    });
    expect(await verifySessionCookie(future, options)).toBeNull();
  });

  test('tolerates a few seconds of clock skew, not more', async () => {
    const ahead = await sessionToken({
      privateKey,
      kid,
      issuedAt: nowSeconds + 2,
      claims: {auth_time: nowSeconds + 2},
    });
    expect((await verifySessionCookie(ahead, options))?.uid).toBe('uid-123');
    const far = await sessionToken({
      privateKey,
      kid,
      issuedAt: nowSeconds + 60,
      claims: {auth_time: nowSeconds + 60},
    });
    expect(await verifySessionCookie(far, options)).toBeNull();
  });

  test('returns null without auth_time', async () => {
    const token = await sessionToken({
      privateKey,
      kid,
      claims: {auth_time: undefined},
    });
    expect(await verifySessionCookie(token, options)).toBeNull();
  });
});
