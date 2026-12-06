import {describe, expect, test} from 'bun:test';

import {SESSION_COOKIE_NAME} from '../../lib/auth/config';
import {
  clearedLegacySessionCookie,
  clearedSessionCookie,
  readCookie,
  sessionCookie,
} from '../../lib/auth/cookie';

describe('sessionCookie', () => {
  test('is host-only, HttpOnly, Secure, Lax, 14 days', () => {
    expect(sessionCookie('abc')).toBe(
      '__Host-matabar-session=abc; Path=/; Max-Age=1209600; HttpOnly; Secure; SameSite=Lax',
    );
  });

  test('uses a __Host- name, which forbids Domain and needs Path=/', () => {
    expect(SESSION_COOKIE_NAME.startsWith('__Host-')).toBe(true);
    expect(sessionCookie('abc')).not.toContain('Domain=');
  });

  test('clearing expires it with the same attributes', () => {
    expect(clearedSessionCookie()).toBe(
      '__Host-matabar-session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
    );
  });

  test('the old domain-wide cookie is expired on the domain it was set for', () => {
    expect(clearedLegacySessionCookie('matabar.online')).toBe(
      '__Secure-matabar-session=; Domain=matabar.online; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
    );
  });
});

describe('readCookie', () => {
  test('finds the named cookie among others', () => {
    expect(
      readCookie('a=1; __Host-matabar-session=tok; b=2', SESSION_COOKIE_NAME),
    ).toBe('tok');
  });

  test('takes the first of duplicates and ignores look-alike names', () => {
    expect(
      readCookie(
        'x__Host-matabar-session=no; __Host-matabar-session=yes; __Host-matabar-session=later',
        SESSION_COOKIE_NAME,
      ),
    ).toBe('yes');
  });

  test('returns undefined when absent or malformed', () => {
    expect(readCookie(null, 'a')).toBeUndefined();
    expect(readCookie('', 'a')).toBeUndefined();
    expect(readCookie('a', 'a')).toBeUndefined();
    expect(readCookie('a=%E0%A4%A', 'a')).toBeUndefined();
  });
});
