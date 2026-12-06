// The account's POST handlers and its deletion, independent of Next.js so the
// tests can call them with plain Requests. app/api/account/*/route.ts wire
// them up.
import type {User} from '../auth';
import {
  currentUnrevokedUser,
  isSameOrigin,
  text,
  withCookies,
  type SessionDeps,
} from '../auth/session';
import {clearedSessionCookie} from '../auth';
import type {Database} from '../db/types';
import {describeError} from '../errors';

export interface AccountDeps extends SessionDeps {
  db: Database;
}

/** A 303 to `location` that clears the session cookie (and the old one). */
function clearedTo(deps: SessionDeps, location: string): Response {
  const headers = withCookies(deps.domain, clearedSessionCookie());
  headers.set('location', location);
  return new Response(null, {status: 303, headers});
}

/**
 * The frame of every account POST: the `Origin` check, the form, and
 * `currentUnrevokedUser`, so a revoked, disabled or deleted account's cookie
 * changes nothing. A request without a live session loses its cookie and goes
 * to the login page; `unavailable` is the answer when the check itself fails.
 */
export async function accountPost(
  request: Request,
  deps: AccountDeps,
  unavailable: string,
  handle: (user: User, form: FormData) => Promise<Response>,
): Promise<Response> {
  const log = deps.log ?? console.warn;
  if (!isSameOrigin(request, deps.origin))
    return text(403, 'cross-site request');

  let form = new FormData();
  try {
    form = await request.formData();
  } catch {
    // No form body: the handler sees no fields.
  }

  let user: User | null;
  try {
    user = await currentUnrevokedUser(request, deps);
  } catch (error) {
    log(`account: ${describeError(error)}`);
    return text(502, unavailable);
  }
  if (!user) return clearedTo(deps, `https://${deps.domain}/login`);
  return handle(user, form);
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
 * The steps, in order. Each kind of stored data adds its step, with a test,
 * in the pull request that stores it (docs/apps/home.md, "Account deletion").
 * Today the site stores nothing of its own, so the only step deletes the
 * Identity Platform user, which ends every session.
 */
export function deletionSteps(deps: AccountDeps): DeletionStep[] {
  return [
    {
      name: 'identity platform user',
      async run(uid) {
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

/**
 * POST /api/account/delete (a form with `confirm=delete`): runs the deletion
 * steps, clears the cookie and goes to the home page. A revoked or unknown
 * session only loses its cookie; a failed step keeps it, so the person can
 * post again and the steps resume.
 */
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
      const finished = await runDeletion(
        user.uid,
        deletionSteps(deps),
        deps.log ?? console.warn,
      );
      if (!finished)
        return text(
          502,
          'the account may not have been deleted; please reload the account page and try again',
        );
      return clearedTo(deps, `https://${deps.domain}/?deleted=1`);
    },
  );
}
