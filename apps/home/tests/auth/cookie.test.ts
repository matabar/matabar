import {describe, expect, test} from 'bun:test';

import {SESSION_COOKIE_NAME} from '../../lib/auth/config';
import {
  clearedSessionCookie,
  readCookie,
  sessionCookie,
} from '../../lib/auth/cookie';

describe('sessionCookie', () => {
  test('is shared with subdomains, HttpOnly, Secure, Lax, 14 days', () => {
    expect(sessionCookie('abc', {domain: 'matabar.online'})).toBe(
      '__Secure-matabar-session=abc; Domain=matabar.online; Path=/; Max-Age=1209600; HttpOnly; Secure; SameSite=Lax',
    );
  });

  test('uses a __Secure- name, which allows Domain (unlike __Host-)', () => {
    expect(SESSION_COOKIE_NAME.startsWith('__Secure-')).toBe(true);
  });

  test('clearing expires it with the same attributes', () => {
    expect(clearedSessionCookie({domain: 'matabar.online'})).toBe(
      '__Secure-matabar-session=; Domain=matabar.online; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
    );
  });
});

describe('readCookie', () => {
  test('finds the named cookie among others', () => {
    expect(
      readCookie('a=1; __Secure-matabar-session=tok; b=2', SESSION_COOKIE_NAME),
    ).toBe('tok');
  });

  test('takes the first of duplicates and ignores look-alike names', () => {
    expect(
      readCookie(
        'x__Secure-matabar-session=no; __Secure-matabar-session=yes; __Secure-matabar-session=later',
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
