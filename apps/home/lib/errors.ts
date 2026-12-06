// What a log line may say about an error: the operation and status only.
// Google's error messages can echo a token, an email address or a document
// path that holds a uid, so they are never logged as they are.
import {AlreadyExistsError, ReadAfterWriteError} from './db/types';
import {IdentityToolkitError} from './identity-toolkit';

export function describeError(error: unknown): string {
  if (
    error instanceof IdentityToolkitError ||
    error instanceof AlreadyExistsError ||
    error instanceof ReadAfterWriteError
  )
    return error.message;
  const code =
    typeof error === 'object' && error !== null
      ? (error as {code?: unknown}).code
      : undefined;
  if (typeof code === 'number') return `firestore: status ${code}`;
  return 'unexpected error';
}
