import {matabar} from '@workspace/auth';

/** Pages that send a signed-out visitor to the login page, and the line for each. */
const REASONS: Record<string, string> = {
  '/account': 'Log in to see your account.',
};

const GENERIC_REASON = 'Log in to continue.';

/**
 * The line that says why a visitor was sent to the login page, chosen from a
 * fixed list by the path of the checked return address. No part of the query
 * text is ever shown.
 */
export function loginReason(returnTo: string): string {
  const url = new URL(returnTo);
  const path = url.hostname === matabar.domain ? url.pathname : '';
  return REASONS[path.replace(/(?<=.)\/$/, '')] ?? GENERIC_REASON;
}

/** The status line, rendered only when the page was opened with `return`. */
export function LoginReason({returnTo}: {returnTo: string | null}) {
  if (returnTo === null) return null;
  return (
    <p role="status" className="mb-8 font-medium">
      {loginReason(returnTo)}
    </p>
  );
}
