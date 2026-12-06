import {describe, expect, test} from 'bun:test';

import {loginUrl, safeReturnUrl} from '../../lib/auth/return-url';

const domain = 'matabar.online';
const fallback = 'https://matabar.online/';

describe('safeReturnUrl', () => {
  test.each([
    ['https://matabar.online/account', 'https://matabar.online/account'],
    ['https://matabar.online/x?y=1#z', 'https://matabar.online/x?y=1#z'],
    ['https://MATABAR.online/', 'https://matabar.online/'],
    ['/account', 'https://matabar.online/account'],
    ['/account?tab=1', 'https://matabar.online/account?tab=1'],
  ])('accepts %s', (value, expected) => {
    expect(safeReturnUrl(value, domain)).toBe(expected);
  });

  test.each([
    null,
    undefined,
    '',
    'https://evil.example/',
    'https://app.matabar.online/',
    'https://a.b.matabar.online/x',
    'https://www.matabar.online/',
    'https://matabar.online.evil.example/',
    'https://evilmatabar.online/',
    'http://matabar.online/',
    '//evil.example/',
    '/\\evil.example/',
    '\\\\evil.example',
    'https:evil.example',
    'javascript:alert(1)',
    'data:text/html,hi',
    'https://user:pass@matabar.online/',
    'https://matabar.online@evil.example/',
    'https://matabar.online:8443/',
    'https://evil.example/\nmatabar.online',
    'https://matabar.online/\u0085',
    'account',
    'not a url',
  ])('rejects %p', value => {
    expect(safeReturnUrl(value, domain)).toBe(fallback);
  });

  test('uses the given fallback', () => {
    expect(
      safeReturnUrl(
        'https://evil.example/',
        domain,
        'https://matabar.online/account',
      ),
    ).toBe('https://matabar.online/account');
  });
});

describe('loginUrl', () => {
  const config = {loginUrl: 'https://matabar.online/login', domain};

  test('carries an allowed return address', () => {
    expect(loginUrl('https://matabar.online/page', config)).toBe(
      'https://matabar.online/login?return=https%3A%2F%2Fmatabar.online%2Fpage',
    );
  });

  test('replaces a subdomain return address with the home page', () => {
    expect(loginUrl('https://app.matabar.online/page', config)).toBe(
      'https://matabar.online/login?return=https%3A%2F%2Fmatabar.online%2F',
    );
  });

  test('replaces a foreign return address with the home page', () => {
    expect(loginUrl('https://evil.example/', config)).toBe(
      'https://matabar.online/login?return=https%3A%2F%2Fmatabar.online%2F',
    );
  });
});
