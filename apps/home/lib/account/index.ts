// The account's POST handlers, what the header and the account pages know of
// the signed-in person, and account deletion, independent of Next.js so the
// tests can call them with plain Requests. app/api/account/*/route.ts,
// app/api/logout/route.ts and lib/server.ts wire them up.
import {clearedSessionCookie, safeReturnUrl, type User} from '../auth';
import {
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
import {
  asProfile,
  createProfile,
  endSessions,
  isSessionCurrent,
  parseDisplayName,
  renameProfile,
  type DisplayNameError,
} from '../profiles';

export interface AccountDeps extends SessionDeps {
  db: Database;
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

/**
 * The frame of every account POST: the `Origin` check, the form, a deletion
 * that is still running (any request of its account finishes it), then
 * `currentUnrevokedUser`, so a revoked, disabled or deleted account's cookie
 * changes nothing, and a session signed out everywhere through the profile is
 * refused too. A request without a live session loses its cookie and goes to
 * the login page. `unavailable` is the answer when the database or Identity
 * Platform fails, here or in `handle`; the failure is logged by status only.
 */
export async function accountPost(
  request: Request,
  deps: AccountDeps,
  unavailable: string,
  handle: (
    user: User,
    form: FormData,
    profile: Profile | null,
  ) => Promise<Response>,
): Promise<Response> {
  if (!isSameOrigin(request, deps.origin))
    return text(403, 'cross-site request');

  let form = new FormData();
  try {
    form = await request.formData();
  } catch {
    // No form body: the handler sees no fields.
  }

  try {
    const signedIn = await deps.auth.getUser(request);
    if (!signedIn) return clearedTo(deps, `https://${deps.domain}/login`);
    const document = await deps.db.profiles.get(signedIn.uid);
    if (document && isDeletionMarker(document))
      return await finishDeletion(signedIn.uid, deps);
    const user = await currentUnrevokedUser(request, deps);
    const profile = asProfile(document);
    if (!user || (profile && !isSessionCurrent(profile, user)))
      return clearedTo(deps, `https://${deps.domain}/login`);
    return await handle(user, form, profile);
  } catch (error) {
    logOf(deps)(`account: ${describeError(error)}`);
    return text(502, unavailable);
  }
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
    async (user, form, profile) => {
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
}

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
      return isSessionCurrent(document, user)
        ? {displayName: document.displayName}
        : null;
    return (await currentUnrevokedUser(request, deps))
      ? {displayName: null}
      : null;
  } catch (error) {
    logOf(deps)(`header: ${describeError(error)}`);
    return {displayName: null};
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
