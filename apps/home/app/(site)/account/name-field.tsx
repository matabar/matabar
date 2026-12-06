import {MAX_DISPLAY_NAME_LENGTH, type DisplayNameError} from '@/lib/profiles';

const MESSAGES: Record<DisplayNameError, string> = {
  empty: 'Enter a name of at least one character.',
  'too-long': `That name is too long. Use at most ${MAX_DISPLAY_NAME_LENGTH} characters.`,
};

/** The error code from a page's `error` query value, or null for anything else. */
export function nameError(value: unknown): DisplayNameError | null {
  return value === 'empty' || value === 'too-long' ? value : null;
}

/**
 * The display name field of the welcome step and the account page. A refused
 * name comes back as an `error` code (the name itself never travels in an
 * address): the reason is shown under the field with `role="alert"`, tied to
 * it by `aria-describedby`, and the field takes the focus (`autofocus`, which
 * needs no JavaScript). The length is checked on the server, in grapheme
 * clusters, so the field has no `maxlength`, which would count code units.
 */
export function NameField({
  defaultValue,
  error,
}: {
  defaultValue: string;
  error: DisplayNameError | null;
}) {
  return (
    <div className="space-y-2">
      <label htmlFor="display-name" className="block font-bold">
        Display name
      </label>
      <p id="display-name-hint" className="text-sm opacity-70">
        1 to {MAX_DISPLAY_NAME_LENGTH} characters. Only you see it, in the
        header and on this page.
      </p>
      <input
        id="display-name"
        name="displayName"
        type="text"
        required
        dir="auto"
        autoComplete="nickname"
        spellCheck={false}
        defaultValue={defaultValue}
        autoFocus={error !== null}
        aria-invalid={error !== null ? true : undefined}
        aria-describedby={
          error !== null
            ? 'display-name-error display-name-hint'
            : 'display-name-hint'
        }
        className="block min-h-11 w-full max-w-md rounded-lg border border-input bg-background px-3 aria-invalid:border-destructive"
      />
      {error !== null ? (
        <p
          id="display-name-error"
          role="alert"
          className="text-sm font-bold text-destructive"
        >
          {MESSAGES[error]}
        </p>
      ) : null}
    </div>
  );
}
