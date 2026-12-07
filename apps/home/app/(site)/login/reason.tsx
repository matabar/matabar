import {Alert, AlertDescription} from '@/components/ui/alert';
import {matabar} from '../../../lib/auth';

/** Pages that send a signed-out visitor to the login page, and the line for each. */
const REASONS: Record<string, string> = {
  '/account': 'Sign in to see your account.',
};

const GENERIC_REASON = 'Sign in to continue.';

/**
 * The line that says why a visitor was sent to the login page, chosen from a
 * fixed list by the path of the checked return address. No part of the query
 * text is ever shown. `returnTo` must come from `safeReturnUrl`; anything that
 * does not parse gets the generic line.
 */
export function loginReason(returnTo: string): string {
  let url: URL;
  try {
    url = new URL(returnTo);
  } catch {
    return GENERIC_REASON;
  }
  const path = url.hostname === matabar.domain ? url.pathname : '';
  return REASONS[path.replace(/(?<=.)\/$/, '')] ?? GENERIC_REASON;
}

/** The status line, rendered only when the page was opened with `return`. */
export function LoginReason({returnTo}: {returnTo: string | null}) {
  if (returnTo === null) return null;
  return (
    <Alert role="status" aria-live="polite">
      <AlertDescription>{loginReason(returnTo)}</AlertDescription>
    </Alert>
  );
}
