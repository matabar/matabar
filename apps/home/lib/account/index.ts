// The account's handlers (sign-in's photo refresh, the account POSTs, the
// photo and its upload), what the header and the account pages know of the
// signed-in person, and account deletion, independent of Next.js so the tests
// can call them with plain Requests. app/api/session/route.ts,
// app/api/account/**/route.ts, app/api/logout/route.ts and lib/server.ts wire
// them up.
import {clearedSessionCookie, safeReturnUrl, type User} from '../auth';
import {
  createSession,
  currentUnrevokedAccount,
  currentUnrevokedUser,
  isSameOrigin,
  text,
  withCookies,
  type SessionDeps,
} from '../auth/session';
import {
  isDeletionMarker,
  type Database,
  type Profile,
  type ProfileDocument,
} from '../db/types';
import {describeError} from '../errors';
import type {UserRecord} from '../identity-toolkit';
import {
  fetchGooglePhoto,
  GOOGLE_PHOTO_TIMEOUT_MS,
  GooglePhotoError,
  type GooglePhotoOptions,
} from '../photos/google';
// Types only: loading lib/photos loads sharp, which only a photo to store
// needs (`encodeWith`).
import type {PhotoOptions} from '../photos';
import {
  claimUploadSlot,
  discardBody,
  readUpload,
  type UploadErrorReason,
} from '../photos/upload';
import {
  asProfile,
  canChangePhoto,
  createProfile,
  endSessions,
  isSessionCurrent,
  parseDisplayName,
  photoSourceOf,
  removePhoto,
  renameProfile,
  storePhoto,
  type DisplayNameError,
  type StorePhotoResult,
} from '../profiles';
import {contentSecurityPolicy, photoDirectives} from '../security-headers';

export interface AccountDeps extends SessionDeps {
  db: Database;
  /** The Google photo fetch; tests pass a fake fetch and a short timeout. */
  googlePhoto?: GooglePhotoOptions;
  /** How long an upload's body may take; tests pass a short one. */
  uploadTimeoutMs?: number;
  /** `encodePhoto` of lib/photos, loaded on first use; tests pass their own. */
  encodePhoto?: (
    bytes: Uint8Array,
    options?: PhotoOptions,
  ) => Promise<Uint8Array>;
}

/**
 * How long a finished deletion's marker outlives the sign-in record: far
 * longer than any request in flight, and it holds nothing personal.
 */
export const MARKER_LIFETIME_MS = 60 * 60 * 1000;

const nowOf = (deps: SessionDeps) => deps.now?.() ?? new Date();
const logOf = (deps: SessionDeps) => deps.log ?? console.warn;

/** A 303 to `location`, uncached. */
function seeOther(location: string): Response {
  return new Response(null, {
    status: 303,
    headers: {location, 'cache-control': 'no-store'},
  });
}

/**
 * A 303 to `location` that clears the session cookie (and the old one). With
 * `clearCache`, it also tells the browser to drop what it cached from the
 * site, so a shared device keeps no copy of an account page.
 */
function clearedTo(
  deps: SessionDeps,
  location: string,
  clearCache = false,
): Response {
  const headers = withCookies(deps.domain, clearedSessionCookie());
  headers.set('location', location);
  if (clearCache) headers.set('clear-site-data', '"cache"');
  return new Response(null, {status: 303, headers});
}

/**
 * A checked return address (from `safeReturnUrl`, so on the site) on
 * `deps.origin`, which is the site itself except under `next dev`.
 */
function onOrigin(deps: SessionDeps, returnTo: string): string {
  const url = new URL(returnTo);
  return `${deps.origin}${url.pathname}${url.search}${url.hash}`;
}

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === 'string' ? value : null;
};

/** The welcome step's address, which continues to `returnTo`. */
export function welcomePath(returnTo: string, error?: DisplayNameError) {
  const query = new URLSearchParams({return: returnTo});
  if (error) query.set('error', error);
  return `/account/welcome?${query}`;
}

/** What an account POST's handler is given once the checks pass. */
type AccountHandler<Body> = (
  user: User,
  body: Body,
  profile: Profile | null,
  record: UserRecord,
) => Promise<Response>;

/**
 * The checks of every account POST, given its form once read (an upload runs
 * them before reading its body, with no form): a deletion that is still
 * running (any request of its account finishes it), then
 * `currentUnrevokedUser`, so a revoked, disabled or deleted account's cookie
 * changes nothing, and a session signed out everywhere through the profile is
 * refused too. A request without a live session loses its cookie and goes to
 * the login page. `unavailable` is the answer when the database or Identity
 * Platform fails, here or in `handle`; the failure is logged by status only.
 */
async function checkedAccount<Body>(
  request: Request,
  deps: AccountDeps,
  unavailable: string,
  body: Body,
  handle: AccountHandler<Body>,
): Promise<Response> {
  try {
    const signedIn = await deps.auth.getUser(request);
    if (!signedIn) return clearedTo(deps, `https://${deps.domain}/login`);
    const document = await deps.db.profiles.get(signedIn.uid);
    if (document && isDeletionMarker(document))
      return await finishDeletion(signedIn.uid, deps);
    const account = await currentUnrevokedAccount(request, deps);
    const profile = asProfile(document);
    if (!account || (profile && !isSessionCurrent(profile, account.user)))
      return clearedTo(deps, `https://${deps.domain}/login`);
    return await handle(account.user, body, profile, account.record);
  } catch (error) {
    logOf(deps)(`account: ${describeError(error)}`);
    return text(502, unavailable);
  }
}

/**
 * The frame of every account POST with a small form: the `Origin` check, the
 * form, then the checks of {@link checkedAccount}.
 */
export async function accountPost(
  request: Request,
  deps: AccountDeps,
  unavailable: string,
  handle: AccountHandler<FormData>,
): Promise<Response> {
  if (!isSameOrigin(request, deps.origin))
    return text(403, 'cross-site request');

  let form = new FormData();
  try {
    form = await request.formData();
  } catch {
    // No form body: the handler sees no fields.
  }
  return checkedAccount(request, deps, unavailable, form, handle);
}

/**
 * One step of an account deletion. Steps run in order, and a deletion that
 * stopped part way runs them all again, so each must succeed when its work is
 * already done.
 */
export interface DeletionStep {
  /** Names the step in logs. */
  name: string;
  run(uid: string): Promise<void>;
}

/**
 * The steps, in order (docs/apps/home.md, "Account deletion"). Each kind of
 * stored data adds its step, with a test, in the pull request that stores it,
 * between the first step and the Identity Platform user.
 */
export function deletionSteps(deps: AccountDeps): DeletionStep[] {
  return [
    {
      // The name and the photo go first, together: the profile becomes a
      // marker that holds nothing personal and makes every later write for
      // the uid fail (`create`) or finish the deletion instead, and
      // `photos/{uid}` is deleted in the same transaction. The marker has no
      // `expireAt`, so it cannot expire while the sign-in record remains. An
      // existing marker is kept as it is; the photo is deleted on every run.
      name: 'profile',
      async run(uid) {
        await deps.db.runTransaction(async t => {
          const document = await t.profiles.get(uid);
          if (!document || !isDeletionMarker(document))
            t.profiles.set(uid, {deleting: true});
          t.photos.delete(uid);
        });
      },
    },
    {
      // Ends every session. Once it is gone, no new request can create a
      // profile: every POST needs `currentUnrevokedUser`. One already past
      // that check still meets the marker, which outlives this step.
      name: 'identity platform user',
      async run(uid) {
        // A marker with `expireAt` means this step already succeeded.
        const document = await deps.db.profiles.get(uid);
        if (document && isDeletionMarker(document) && document.expireAt) return;
        try {
          await deps.toolkit.deleteUser(uid);
        } catch (error) {
          // A timeout may hide a deletion that went through, and a retry finds
          // the user gone: either way the step is done when no user is left.
          if ((await deps.toolkit.lookupUser(uid)) === null) return;
          throw error;
        }
      },
    },
    {
      // The sign-in record is gone, so the marker may expire: the TTL policy
      // on profiles.expireAt removes it. It is not deleted here, so a request
      // that passed its checks before the Identity Platform step and creates
      // the profile late still fails on it. An `expireAt` already set is kept.
      name: 'deletion marker',
      async run(uid) {
        await deps.db.runTransaction(async t => {
          const document = await t.profiles.get(uid);
          if (document && isDeletionMarker(document) && document.expireAt)
            return;
          t.profiles.set(uid, {
            deleting: true,
            expireAt: new Date(nowOf(deps).getTime() + MARKER_LIFETIME_MS),
          });
        });
      },
    },
  ];
}

/**
 * Runs the steps in order and stops at the first that fails, which it logs by
 * name and status only. True when every step finished.
 */
export async function runDeletion(
  uid: string,
  steps: DeletionStep[],
  log: (message: string) => void,
): Promise<boolean> {
  for (const step of steps) {
    try {
      await step.run(uid);
    } catch (error) {
      log(`delete account: ${step.name}: ${describeError(error)}`);
      return false;
    }
  }
  return true;
}

/** Runs every deletion step of `uid` from the start; true once all finished. */
export const resumeDeletion = (uid: string, deps: AccountDeps) =>
  runDeletion(uid, deletionSteps(deps), logOf(deps));

/**
 * Runs the deletion and answers: home with the cookie and the cache cleared,
 * or a 502 that keeps the cookie, so posting again (or any request of the
 * account) resumes it.
 */
async function finishDeletion(
  uid: string,
  deps: AccountDeps,
): Promise<Response> {
  if (await resumeDeletion(uid, deps))
    return clearedTo(deps, `https://${deps.domain}/?deleted=1`, true);
  return text(
    502,
    'the account may not have been deleted; please reload the account page and try again',
  );
}

/** POST /api/account/delete (a form with `confirm=delete`): deletes the account. */
export function deleteAccount(
  request: Request,
  deps: AccountDeps,
): Promise<Response> {
  return accountPost(
    request,
    deps,
    'account service unavailable; nothing was deleted, please try again',
    async (user, form) => {
      if (form.get('confirm') !== 'delete')
        return text(400, 'confirmation missing');
      return finishDeletion(user.uid, deps);
    },
  );
}

/**
 * POST /api/account/profile (the welcome step's Continue, fields
 * `displayName` and `return`): creates the profile and goes on to the checked
 * return address. A refused name goes back to the welcome step with the
 * reason; a profile that already exists (a double submit) is left as it is.
 */
export function saveWelcome(
  request: Request,
  deps: AccountDeps,
): Promise<Response> {
  return accountPost(
    request,
    deps,
    'account service unavailable; nothing was saved, please try again',
    async (user, form, profile, record) => {
      const returnTo = safeReturnUrl(field(form, 'return'), deps.domain);
      if (profile) return seeOther(onOrigin(deps, returnTo));
      const name = parseDisplayName(form.get('displayName'));
      if (!name.ok)
        return seeOther(
          `${deps.origin}${welcomePath(returnTo, name.error)}#display-name`,
        );
      const result = await createProfile(
        deps.db,
        user.uid,
        name.name,
        nowOf(deps),
      );
      if (
        !result.created &&
        result.existing &&
        isDeletionMarker(result.existing)
      )
        return finishDeletion(user.uid, deps);
      // The Google photo, from the record just read; a failure leaves the
      // profile without a photo (initials) and is only logged.
      if (result.created) await refreshGooglePhoto(user.uid, deps, record);
      return seeOther(onOrigin(deps, returnTo));
    },
  );
}

/**
 * POST /api/account/name (field `displayName`): changes the display name and
 * goes back to the account page, with the reason when the name is refused.
 */
export function renameAccount(
  request: Request,
  deps: AccountDeps,
): Promise<Response> {
  return accountPost(
    request,
    deps,
    'account service unavailable; the name was not changed, please try again',
    async (user, form, profile) => {
      const welcome = `${deps.origin}${welcomePath(`https://${deps.domain}/account`)}`;
      if (!profile) return seeOther(welcome);
      const name = parseDisplayName(form.get('displayName'));
      if (!name.ok)
        return seeOther(
          `${deps.origin}/account?error=${name.error}#display-name`,
        );
      const found = await renameProfile(
        deps.db,
        user.uid,
        name.name,
        nowOf(deps),
      );
      if (found && isDeletionMarker(found))
        return finishDeletion(user.uid, deps);
      if (!found) return seeOther(welcome);
      return seeOther(`${deps.origin}/account?saved=name`);
    },
  );
}

/** The encoded Google photo of `record`; throws a photo error when there is none. */
async function googlePhotoOf(
  record: UserRecord,
  deps: AccountDeps,
): Promise<Uint8Array> {
  const bytes = await fetchGooglePhoto(record.googlePhotoUrl, deps.googlePhoto);
  return encodeWith(bytes, deps);
}

/**
 * `bytes` through `encodePhoto` (the centre square unless `options` say
 * otherwise); throws its `PhotoError`.
 */
async function encodeWith(
  bytes: Uint8Array,
  deps: AccountDeps,
  options: PhotoOptions = {},
): Promise<Uint8Array> {
  if (deps.encodePhoto) return deps.encodePhoto(bytes, options);
  // Loaded here, not at start-up: only a photo to store needs sharp.
  const {encodePhoto} = await import('../photos');
  return encodePhoto(bytes, options);
}

/**
 * The photo errors' messages (the reason only), or null for any other error.
 * lib/photos' `PhotoError` is recognised by its shape (a `reason` and a
 * `photo: <reason>` message), so this loads nothing and cannot throw.
 */
function photoErrorMessage(error: unknown): string | null {
  if (error instanceof GooglePhotoError) return error.message;
  return pipelineErrorReason(error) === null ? null : (error as Error).message;
}

/** The reason of lib/photos' `PhotoError`, by its shape, or null. */
function pipelineErrorReason(error: unknown): string | null {
  if (
    error instanceof Error &&
    typeof (error as {reason?: unknown}).reason === 'string' &&
    /^photo: [a-z-]+$/.test(error.message)
  )
    return (error as Error & {reason: string}).reason;
  return null;
}

/**
 * Fetches the Google photo of `uid` again and stores it if it changed while
 * the source is still `google` (`storePhoto`'s `refresh`). Without `record`,
 * it is read from Identity Platform. Nothing is fetched unless the profile
 * exists and its source is `google`. Never throws: every failure is logged by
 * reason or status only.
 */
async function refreshGooglePhoto(
  uid: string,
  deps: AccountDeps,
  record?: UserRecord,
): Promise<void> {
  try {
    const profile = asProfile(await deps.db.profiles.get(uid));
    if (!profile || photoSourceOf(profile) !== 'google') return;
    const found = record ?? (await deps.toolkit.lookupUser(uid));
    if (!found) return;
    const bytes = await googlePhotoOf(found, deps);
    await storePhoto(deps.db, uid, bytes, 'refresh', nowOf(deps));
  } catch (error) {
    if (error instanceof GooglePhotoError && error.reason === 'none') return;
    logOf(deps)(`photo: ${photoErrorMessage(error) ?? describeError(error)}`);
  }
}

/**
 * Resolves when `work` settles or after `ms`, whichever comes first; `work`
 * goes on by itself after that.
 */
function atMost(work: Promise<void>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    work,
    new Promise<void>(resolve => {
      timer = setTimeout(resolve, ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * POST /api/session: `createSession`, then, for a profile whose photo source
 * is `google`, the Google photo is fetched again and stored if it changed. It
 * never fails the sign-in and holds the answer for at most the photo timeout
 * (2 seconds); a slower refresh finishes after the answer or not at all.
 */
export function signIn(request: Request, deps: AccountDeps): Promise<Response> {
  return createSession(request, deps, user =>
    atMost(
      refreshGooglePhoto(user.uid, deps),
      deps.googlePhoto?.timeoutMs ?? GOOGLE_PHOTO_TIMEOUT_MS,
    ),
  );
}

/** The account page's photo section, with a status or error code. */
const photoResult = (deps: SessionDeps, query: string) =>
  seeOther(`${deps.origin}/account?${query}#photo`);

/**
 * POST /api/account/photo/google ("Use my Google photo"): fetches the Google
 * photo now and makes Google the source again. Counted against the daily
 * limit, which is checked before the fetch and again when storing.
 */
export function switchToGooglePhoto(
  request: Request,
  deps: AccountDeps,
): Promise<Response> {
  return accountPost(
    request,
    deps,
    'account service unavailable; the photo was not changed, please try again',
    async (user, _form, profile, record) => {
      if (!profile)
        return seeOther(
          `${deps.origin}${welcomePath(`https://${deps.domain}/account`)}`,
        );
      if (!canChangePhoto(profile, nowOf(deps)))
        return photoResult(deps, 'error=photo-limit');
      let bytes: Uint8Array;
      try {
        bytes = await googlePhotoOf(record, deps);
      } catch (error) {
        const message = photoErrorMessage(error);
        if (message === null) throw error;
        logOf(deps)(`photo: ${message}`);
        return photoResult(deps, 'error=photo-google');
      }
      const result = await storePhoto(
        deps.db,
        user.uid,
        bytes,
        'google',
        nowOf(deps),
      );
      if (result.stored) return photoResult(deps, 'saved=photo');
      return notStored(result, user.uid, deps);
    },
  );
}

/** Where a stored photo's write ends when it was not stored. */
function notStored(
  result: Exclude<StorePhotoResult, {stored: true}>,
  uid: string,
  deps: AccountDeps,
): Promise<Response> | Response {
  if (result.reason === 'limit') return photoResult(deps, 'error=photo-limit');
  if (
    result.reason === 'gone' &&
    result.document &&
    isDeletionMarker(result.document)
  )
    return finishDeletion(uid, deps);
  return seeOther(
    `${deps.origin}${welcomePath(`https://${deps.domain}/account`)}`,
  );
}

/** The account page's error code for each refused upload. */
const UPLOAD_ERRORS: Record<UploadErrorReason, string> = {
  'too-big': 'photo-too-big',
  missing: 'photo-missing',
  heic: 'photo-heic',
  type: 'photo-type',
  slow: 'photo-slow',
  // Nobody is left to read it; the browser shows its own error.
  aborted: 'photo-missing',
  framing: 'photo-framing',
};

/** The account page's error code for each photo the pipeline refused. */
const PIPELINE_ERRORS: Record<string, string> = {
  'too-large': 'photo-pixels',
  'small-crop': 'photo-small-crop',
};

/**
 * POST /api/account/photo (a multipart form with the file in `photo`):
 * stores an uploaded photo and makes `upload` the source. The account checks,
 * the daily limit and a place among the uploads in flight
 * (`claimUploadSlot`) come before the body is read; then `readUpload` (the
 * 10 MiB limit, declared and read, JPEG, PNG or WebP by their first bytes,
 * and the cropper's framing fields, all or none), `encodePhoto` with that
 * framing or the centre square, and `storePhoto`, whose
 * transaction checks the limit again and that no deletion has started. Every
 * refusal comes back to `/account#photo` with its code; only a failing
 * database or Identity Platform answers 502.
 */
export async function uploadAccountPhoto(
  request: Request,
  deps: AccountDeps,
): Promise<Response> {
  if (!isSameOrigin(request, deps.origin)) {
    await request.body?.cancel().catch(() => undefined);
    return text(403, 'cross-site request');
  }
  const response = await checkedAccount(
    request,
    deps,
    'account service unavailable; the photo was not changed, please try again',
    undefined,
    async (user, _body, profile) => {
      if (!profile)
        return seeOther(
          `${deps.origin}${welcomePath(`https://${deps.domain}/account`)}`,
        );
      if (!canChangePhoto(profile, nowOf(deps)))
        return photoResult(deps, 'error=photo-limit');
      const release = claimUploadSlot();
      if (!release) {
        logOf(deps)('photo upload: busy');
        return photoResult(deps, 'error=photo-busy');
      }
      try {
        return await storeUpload(request, user, deps);
      } finally {
        release();
      }
    },
  );
  // An answer given before the upload was read (no session, the limit, no
  // place, a failing database): drop the rest of it, so the browser gets the
  // answer.
  if (!request.bodyUsed) await discardBody(request.body);
  return response;
}

/** Reads, checks, encodes and stores an upload, once it has its place. */
async function storeUpload(
  request: Request,
  user: User,
  deps: AccountDeps,
): Promise<Response> {
  const upload = await readUpload(request, deps.uploadTimeoutMs);
  if (!upload.ok) {
    logOf(deps)(`photo upload: ${upload.reason}`);
    return photoResult(deps, `error=${UPLOAD_ERRORS[upload.reason]}`);
  }
  let bytes: Uint8Array;
  try {
    bytes = await encodeWith(
      upload.bytes,
      deps,
      upload.framing ? {framing: upload.framing} : {},
    );
  } catch (error) {
    const reason = pipelineErrorReason(error);
    if (reason === null) throw error;
    logOf(deps)(`photo upload: ${reason}`);
    return photoResult(
      deps,
      `error=${PIPELINE_ERRORS[reason] ?? 'photo-unreadable'}`,
    );
  }
  const result = await storePhoto(
    deps.db,
    user.uid,
    bytes,
    'upload',
    nowOf(deps),
  );
  if (result.stored) return photoResult(deps, 'saved=photo');
  return notStored(result, user.uid, deps);
}

/**
 * POST /api/account/photo/remove ("Remove photo"): no photo, initials
 * instead, until "Use my Google photo" or an upload. Never limited.
 */
export function removeAccountPhoto(
  request: Request,
  deps: AccountDeps,
): Promise<Response> {
  return accountPost(
    request,
    deps,
    'account service unavailable; the photo was not removed, please try again',
    async (user, _form, profile) => {
      const welcome = `${deps.origin}${welcomePath(`https://${deps.domain}/account`)}`;
      if (!profile) return seeOther(welcome);
      const found = await removePhoto(deps.db, user.uid, nowOf(deps));
      if (found && isDeletionMarker(found))
        return finishDeletion(user.uid, deps);
      if (!found) return seeOther(welcome);
      return photoResult(deps, 'saved=photo-removed');
    },
  );
}

/** A year: a photo address names its version, so its bytes never change. */
const PHOTO_MAX_AGE_SECONDS = 365 * 24 * 3600;

/**
 * The headers of a served photo: never sniffed, no active content even if
 * opened on its own, cached only by the browser. An address whose `v` is the
 * stored version keeps for a year; any other must be checked again.
 */
function photoResponseHeaders(current: boolean): HeadersInit {
  return {
    'content-type': 'image/webp',
    'x-content-type-options': 'nosniff',
    // proxy.ts sends the same policy (policyFor in lib/security-headers.ts);
    // setting it here too keeps it on the photo whichever header Next.js keeps.
    'content-security-policy': contentSecurityPolicy(photoDirectives),
    'cache-control': current
      ? `private, max-age=${PHOTO_MAX_AGE_SECONDS}, immutable`
      : 'private, no-cache',
  };
}

/**
 * GET /api/account/photo?v=<version>: the signed-in person's own photo, and
 * nobody else's (there is no uid in the address). The cookie is verified
 * locally and the profile's `sessionsValidSince` checked, as in the header;
 * no profile, a deletion marker, a stale session or no stored photo answer
 * 404.
 */
export async function servePhoto(
  request: Request,
  deps: AccountDeps,
): Promise<Response> {
  try {
    const user = await deps.auth.getUser(request);
    if (!user) return text(404, 'no photo');
    const profile = asProfile(await deps.db.profiles.get(user.uid));
    if (!profile || !isSessionCurrent(profile, user))
      return text(404, 'no photo');
    const photo = await deps.db.photos.get(user.uid);
    if (!photo) return text(404, 'no photo');
    const version = new URL(request.url).searchParams.get('v');
    return new Response(new Uint8Array(photo.bytes), {
      headers: photoResponseHeaders(version === String(photo.version)),
    });
  } catch (error) {
    logOf(deps)(`photo: ${describeError(error)}`);
    return text(502, 'photo unavailable');
  }
}

/**
 * POST /api/logout (a form): signs out everywhere. It revokes the user's
 * sessions in Identity Platform (POSTs elsewhere stop working) and writes
 * `sessionsValidSince` into the profile (other browsers stop showing it at
 * their next request), then clears the cookie and the browser's cache of the
 * site and goes to the checked `return` address. Either write may fail; the
 * cookie is cleared regardless, and the failure is logged by status only.
 */
export async function signOut(
  request: Request,
  deps: AccountDeps,
): Promise<Response> {
  const log = logOf(deps);
  if (!isSameOrigin(request, deps.origin))
    return text(403, 'cross-site request');

  let returnTo: string | null = null;
  try {
    returnTo = field(await request.formData(), 'return');
  } catch {
    // No form body: fall back to the home page.
  }

  const user = await deps.auth.getUser(request);
  if (user) {
    try {
      await deps.toolkit.revokeSessions(user.uid);
    } catch (error) {
      log(`logout: ${describeError(error)}`);
    }
    try {
      const found = await endSessions(deps.db, user.uid, nowOf(deps));
      if (found && isDeletionMarker(found))
        await resumeDeletion(user.uid, deps);
    } catch (error) {
      log(`logout: ${describeError(error)}`);
    }
  }

  return clearedTo(deps, safeReturnUrl(returnTo, deps.domain), true);
}

/** What the header shows of a signed-in person. */
export interface HeaderAccount {
  /** The display name, or null before the welcome step ("Account"). */
  displayName: string | null;
  /** The stored photo's version, or null without one (initials instead). */
  photoVersion: number | null;
}

/** The header's view of a profile. */
export const headerOf = (profile: Profile): HeaderAccount => ({
  displayName: profile.displayName,
  photoVersion: profile.photoVersion ?? null,
});

/**
 * The header's view of a request: null when signed out, else the display
 * name. The cookie is verified locally and the profile read; a cookie from
 * before a sign-out everywhere counts as signed out, and a deletion still
 * running is finished first. Without a profile, Identity Platform decides:
 * a new account shows "Account", a deleted or revoked one is signed out.
 * A failed read shows "Account" rather than break the page.
 */
export async function headerAccount(
  request: Request,
  deps: AccountDeps,
): Promise<HeaderAccount | null> {
  const user = await deps.auth.getUser(request);
  if (!user) return null;
  try {
    const document = await deps.db.profiles.get(user.uid);
    if (document && isDeletionMarker(document)) {
      await resumeDeletion(user.uid, deps);
      return null;
    }
    if (document)
      return isSessionCurrent(document, user) ? headerOf(document) : null;
    return (await currentUnrevokedUser(request, deps))
      ? {displayName: null, photoVersion: null}
      : null;
  } catch (error) {
    logOf(deps)(`header: ${describeError(error)}`);
    return {displayName: null, photoVersion: null};
  }
}

export type AccountView =
  | {kind: 'signed-out'}
  /** A deletion that was still running has just finished. */
  | {kind: 'deleted'}
  /** A deletion is running and could not finish now. */
  | {kind: 'deleting'}
  /** Signed in, before the welcome step. */
  | {kind: 'new'; user: User}
  | {kind: 'profile'; user: User; profile: Profile};

/**
 * The account pages' view of a request, with the same checks as a POST:
 * `currentUnrevokedUser`, the profile's `sessionsValidSince`, and a running
 * deletion finished first. Failures are thrown, for the error page.
 */
export async function accountView(
  request: Request,
  deps: AccountDeps,
): Promise<AccountView> {
  const signedIn = await deps.auth.getUser(request);
  if (!signedIn) return {kind: 'signed-out'};
  const document: ProfileDocument | null = await deps.db.profiles.get(
    signedIn.uid,
  );
  if (document && isDeletionMarker(document))
    return (await resumeDeletion(signedIn.uid, deps))
      ? {kind: 'deleted'}
      : {kind: 'deleting'};
  const user = await currentUnrevokedUser(request, deps);
  if (!user) return {kind: 'signed-out'};
  const profile = asProfile(document);
  if (!profile) return {kind: 'new', user};
  if (!isSessionCurrent(profile, user)) return {kind: 'signed-out'};
  return {kind: 'profile', user, profile};
}

/**
 * Where /login sends a visitor who is already signed in, or null to show the
 * sign-in. It uses the account pages' own check (`accountView`), not the
 * header's, so a cookie that Identity Platform revoked but the profile still
 * accepts gets the sign-in instead of bouncing between /login and /account.
 */
export function signedInDestination(
  view: AccountView,
  returnTo: string,
): string | null {
  switch (view.kind) {
    case 'signed-out':
    case 'deleted':
      return null;
    case 'new':
      return welcomePath(returnTo);
    default:
      return returnTo;
  }
}
