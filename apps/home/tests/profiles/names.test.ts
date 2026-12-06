import {describe, expect, test} from 'bun:test';

import {
  cleanDisplayName,
  graphemeCount,
  initialsOf,
  isSessionCurrent,
  parseDisplayName,
  suggestedDisplayName,
} from '../../lib/profiles';

/** Hebrew with niqqud: four letters, each with its points, so 4 clusters. */
const SHALOM = 'שָׁלוֹם';
/** One family emoji: four people joined by U+200D, 11 code units, 1 cluster. */
const FAMILY = '👨‍👩‍👧‍👦';

/** Every character the rules remove. */
const REMOVED = [
  ...Array.from({length: 0x20}, (_, i) => i),
  0x7f,
  ...Array.from({length: 0x20}, (_, i) => 0x80 + i),
  0x200e,
  0x200f,
  0x202a,
  0x202b,
  0x202c,
  0x202d,
  0x202e,
  0x2066,
  0x2067,
  0x2068,
  0x2069,
].map(code => String.fromCharCode(code));

describe('display name rules', () => {
  test('trim and normalise to NFC', () => {
    // "e" and a combining acute become one "é".
    expect(parseDisplayName('  Renée  ')).toEqual({
      ok: true,
      name: 'Renée',
    });
  });

  test('count Hebrew with niqqud by letter, not by code point', () => {
    expect(SHALOM.length).toBe(7);
    expect(graphemeCount(SHALOM)).toBe(4);
    const name = Array(10).fill(SHALOM).join('');
    expect(parseDisplayName(name)).toEqual({ok: true, name});
    expect(parseDisplayName(`${name}א`)).toEqual({
      ok: false,
      error: 'too-long',
    });
  });

  test('count a family emoji once and keep its joiners', () => {
    expect(graphemeCount(FAMILY)).toBe(1);
    const forty = FAMILY.repeat(40);
    expect(parseDisplayName(forty)).toEqual({ok: true, name: forty});
    expect(parseDisplayName(FAMILY.repeat(41))).toEqual({
      ok: false,
      error: 'too-long',
    });
  });

  test('keep the zero-width non-joiner some scripts need', () => {
    const persian = 'می‌خواهم';
    expect(parseDisplayName(persian)).toEqual({ok: true, name: persian});
  });

  test('remove each control, direction mark, embedding, override and isolate', () => {
    expect(REMOVED).toHaveLength(76);
    for (const c of REMOVED) {
      expect(cleanDisplayName(`a${c}b`)).toBe('ab');
      expect(parseDisplayName(` ${c} `)).toEqual({ok: false, error: 'empty'});
    }
    // An override cannot reverse the text after the name.
    expect(cleanDisplayName('evil‮gnp.exe')).toBe('evilgnp.exe');
  });

  test('refuse an empty, missing or huge value', () => {
    expect(parseDisplayName('')).toEqual({ok: false, error: 'empty'});
    expect(parseDisplayName('   ')).toEqual({ok: false, error: 'empty'});
    expect(parseDisplayName(null)).toEqual({ok: false, error: 'empty'});
    expect(parseDisplayName('a'.repeat(1001))).toEqual({
      ok: false,
      error: 'too-long',
    });
    expect(parseDisplayName('a'.repeat(40))).toEqual({
      ok: true,
      name: 'a'.repeat(40),
    });
    expect(parseDisplayName('a'.repeat(41))).toEqual({
      ok: false,
      error: 'too-long',
    });
  });

  test('suggest the Google name, cleaned and cut to 40 clusters', () => {
    expect(suggestedDisplayName({name: ' Ada‮ Lovelace '})).toBe(
      'Ada Lovelace',
    );
    expect(suggestedDisplayName({name: FAMILY.repeat(45)})).toBe(
      FAMILY.repeat(40),
    );
    expect(suggestedDisplayName({name: `${'a'.repeat(39)} b`})).toBe(
      'a'.repeat(39),
    );
    expect(suggestedDisplayName({})).toBe('');
  });
});

describe('session validity', () => {
  const profile = {
    displayName: 'Ada',
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };

  test('a profile never signed out everywhere accepts every session', () => {
    expect(isSessionCurrent(profile, {authTime: 0})).toBe(true);
  });

  test('a sign-out everywhere ends sessions signed in before it', () => {
    const signedOut = {
      ...profile,
      sessionsValidSince: new Date('2026-12-03T12:00:00.500Z'),
    };
    const at = Date.parse('2026-12-03T12:00:00Z') / 1000;
    expect(isSessionCurrent(signedOut, {authTime: at - 1})).toBe(false);
    expect(isSessionCurrent(signedOut, {authTime: at})).toBe(true);
  });
});

test('initials take the first cluster of the first two words', () => {
  expect(initialsOf('Ada Lovelace')).toBe('AL');
  expect(initialsOf('ada')).toBe('A');
  expect(initialsOf('  grace  brewster murray ')).toBe('GB');
  expect(initialsOf(SHALOM)).toBe('שָׁ');
  expect(initialsOf(`${FAMILY} x`)).toBe(`${FAMILY}X`);
});
