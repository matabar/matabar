// Display names and session validity, the parts of `profiles/{uid}` that this
// module owns, independent of Next.js so the tests can call them directly.
// lib/account wires them into the account's POST handlers and pages.
import type {User} from '../auth';
import {
  AlreadyExistsError,
  isDeletionMarker,
  type Database,
  type Profile,
  type ProfileDocument,
} from '../db/types';

/** The most grapheme clusters a display name may have. */
export const MAX_DISPLAY_NAME_LENGTH = 40;
/**
 * Raw input longer than this (UTF-16 code units) is refused before it is
 * cleaned, so a huge post costs nothing. A name of 40 family emoji (11 code
 * units each) still fits.
 */
const MAX_INPUT_LENGTH = 1000;

/**
 * Characters removed from every name: C0 controls and DEL (U+0000 to U+001F,
 * U+007F), C1 controls (U+0080 to U+009F), the marks U+200E and U+200F, the
 * embeddings and overrides U+202A to U+202E, and the isolates U+2066 to
 * U+2069. A name can then neither hide text nor reverse the page around it.
 * The joiners U+200C and U+200D stay: emoji sequences and some scripts need
 * them.
 */
function isRemoved(character: string): boolean {
  const code = character.codePointAt(0) ?? 0;
  return (
    code <= 0x1f ||
    (code >= 0x7f && code <= 0x9f) ||
    code === 0x200e ||
    code === 0x200f ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069)
  );
}

const segmenter = new Intl.Segmenter(undefined, {granularity: 'grapheme'});

/** The number of grapheme clusters: an emoji or a letter with its marks counts once. */
export function graphemeCount(value: string): number {
  return [...segmenter.segment(value)].length;
}

/** NFC, without the removed characters, trimmed. */
export function cleanDisplayName(raw: string): string {
  return [...raw.normalize('NFC')]
    .filter(character => !isRemoved(character))
    .join('')
    .trim();
}

export type DisplayNameError = 'empty' | 'too-long';

export type DisplayNameResult =
  {ok: true; name: string} | {ok: false; error: DisplayNameError};

/** Checks a posted name: 1 to 40 grapheme clusters once cleaned. */
export function parseDisplayName(raw: unknown): DisplayNameResult {
  if (typeof raw !== 'string') return {ok: false, error: 'empty'};
  if (raw.length > MAX_INPUT_LENGTH) return {ok: false, error: 'too-long'};
  const name = cleanDisplayName(raw);
  if (name === '') return {ok: false, error: 'empty'};
  if (graphemeCount(name) > MAX_DISPLAY_NAME_LENGTH)
    return {ok: false, error: 'too-long'};
  return {ok: true, name};
}

/**
 * The name the welcome step suggests: the Google name, cleaned and cut to 40
 * grapheme clusters, or empty when Google gave none.
 */
export function suggestedDisplayName(user: Pick<User, 'name'>): string {
  const name = cleanDisplayName((user.name ?? '').slice(0, MAX_INPUT_LENGTH));
  let out = '';
  let count = 0;
  for (const {segment} of segmenter.segment(name)) {
    if (++count > MAX_DISPLAY_NAME_LENGTH) break;
    out += segment;
  }
  return out.trim();
}

/** The stored profile, or null when there is none or a deletion is running. */
export const asProfile = (document: ProfileDocument | null): Profile | null =>
  document === null || isDeletionMarker(document) ? null : document;

/**
 * Whether a session cookie is still good for showing the profile: false when
 * the person signed out everywhere after this cookie's sign-in.
 */
export function isSessionCurrent(
  profile: Profile,
  user: Pick<User, 'authTime'>,
): boolean {
  if (!profile.sessionsValidSince) return true;
  return (
    user.authTime >= Math.floor(profile.sessionsValidSince.getTime() / 1000)
  );
}

/**
 * Creates the profile (the welcome step's Continue). Firestore's `create`
 * fails on any existing document, a deletion marker included, so a double
 * submit changes nothing and a deletion is never undone. Returns what was
 * there instead when the profile was not created.
 */
export async function createProfile(
  db: Database,
  uid: string,
  displayName: string,
  now: Date,
): Promise<
  {created: true} | {created: false; existing: ProfileDocument | null}
> {
  try {
    await db.profiles.create(uid, {
      displayName,
      createdAt: now,
      updatedAt: now,
    });
    return {created: true};
  } catch (error) {
    if (!(error instanceof AlreadyExistsError)) throw error;
    return {created: false, existing: await db.profiles.get(uid)};
  }
}

/**
 * Changes the display name of an existing profile. Returns the document as it
 * was found: when it is null or a deletion marker, nothing was written.
 */
export function renameProfile(
  db: Database,
  uid: string,
  displayName: string,
  now: Date,
): Promise<ProfileDocument | null> {
  return db.runTransaction(async t => {
    const document = await t.profiles.get(uid);
    const profile = asProfile(document);
    if (profile) t.profiles.set(uid, {...profile, displayName, updatedAt: now});
    return document;
  });
}

/**
 * Sign out everywhere: every session that signed in before `now` stops
 * showing the profile. Returns the document as it was found: when it is null
 * or a deletion marker, nothing was written.
 */
export function endSessions(
  db: Database,
  uid: string,
  now: Date,
): Promise<ProfileDocument | null> {
  return db.runTransaction(async t => {
    const document = await t.profiles.get(uid);
    const profile = asProfile(document);
    if (profile)
      t.profiles.set(uid, {
        ...profile,
        sessionsValidSince: now,
        updatedAt: now,
      });
    return document;
  });
}
