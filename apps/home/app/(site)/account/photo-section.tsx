import {Button} from '@/components/ui/button';

import {Avatar} from '@/app/_components/avatar';
import type {Profile} from '@/lib/db/types';
import {PHOTO_CHANGES_PER_DAY, photoSourceOf} from '@/lib/profiles';

export type PhotoError = 'photo-limit' | 'photo-google';
export type PhotoSaved = 'photo' | 'photo-removed';

const ERRORS: Record<PhotoError, string> = {
  'photo-limit': `You have changed your photo ${PHOTO_CHANGES_PER_DAY} times today. Try again tomorrow; removing it is always possible.`,
  'photo-google':
    'Your Google photo could not be loaded, so nothing changed. Try again later.',
};

const SAVED: Record<PhotoSaved, string> = {
  photo: 'Photo updated.',
  'photo-removed': 'Photo removed.',
};

/** The photo error code from a page's `error` query value, or null. */
export function photoError(value: unknown): PhotoError | null {
  return value === 'photo-limit' || value === 'photo-google' ? value : null;
}

/** The photo status code from a page's `saved` query value, or null. */
export function photoSaved(value: unknown): PhotoSaved | null {
  return value === 'photo' || value === 'photo-removed' ? value : null;
}

/** What the section says about the current photo. */
function describe(profile: Profile): string {
  switch (photoSourceOf(profile)) {
    case 'google':
      return profile.photoVersion === undefined
        ? 'Your Google photo could not be loaded, so the site shows your initials. It tries again each time you sign in.'
        : 'Your Google photo. It is updated each time you sign in.';
    case 'upload':
      return 'A photo you uploaded.';
    case 'none':
      return 'No photo: the site shows your initials.';
  }
}

/**
 * The account page's photo: the photo (or initials), what it is, and plain
 * forms for "Use my Google photo" and "Remove photo", so it works without
 * JavaScript. A result comes back as a code in the query and is shown in a
 * status line, an error with `role="alert"`.
 */
export function PhotoSection({
  profile,
  error,
  saved,
}: {
  profile: Profile;
  error: PhotoError | null;
  saved: PhotoSaved | null;
}) {
  const source = photoSourceOf(profile);
  const canUseGoogle =
    source !== 'google' || profile.photoVersion === undefined;
  return (
    <section id="photo" aria-labelledby="photo-heading" className="mb-10">
      <h2 id="photo-heading" className="mb-4 text-lg font-bold">
        Photo
      </h2>
      <div className="mb-4 flex items-center gap-4">
        <Avatar
          displayName={profile.displayName}
          photoVersion={profile.photoVersion ?? null}
          size={96}
        />
        <p>{describe(profile)} Only you see it.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {canUseGoogle ? (
          <form method="post" action="/api/account/photo/google">
            <Button
              type="submit"
              variant="outline"
              size="lg"
              className="min-h-11"
            >
              Use my Google photo
            </Button>
          </form>
        ) : null}
        {source !== 'none' ? (
          <form method="post" action="/api/account/photo/remove">
            <Button
              type="submit"
              variant="outline"
              size="lg"
              className="min-h-11"
            >
              Remove photo
            </Button>
          </form>
        ) : null}
      </div>
      {error !== null ? (
        <p role="alert" className="mt-4 text-sm font-bold text-destructive">
          {ERRORS[error]}
        </p>
      ) : (
        <p role="status" className="mt-4 text-sm">
          {saved !== null ? SAVED[saved] : null}
        </p>
      )}
    </section>
  );
}
