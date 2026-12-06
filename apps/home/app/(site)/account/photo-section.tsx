import Link from 'next/link';

import {Button} from '@/components/ui/button';

import {Avatar} from '@/app/_components/avatar';
import type {Profile} from '@/lib/db/types';
import {
  MAX_UPLOAD_BYTES,
  UPLOAD_ACCEPT,
  UPLOAD_FIELD,
} from '@/lib/photos/upload';
import {PHOTO_CHANGES_PER_DAY, photoSourceOf} from '@/lib/profiles';

const PHOTO_ERRORS = [
  'photo-limit',
  'photo-google',
  'photo-too-big',
  'photo-missing',
  'photo-heic',
  'photo-type',
  'photo-pixels',
  'photo-unreadable',
  'photo-busy',
  'photo-slow',
] as const;

export type PhotoError = (typeof PHOTO_ERRORS)[number];
export type PhotoSaved = 'photo' | 'photo-removed';

const ERRORS: Record<PhotoError, string> = {
  'photo-limit': `You have changed your photo ${PHOTO_CHANGES_PER_DAY} times today. Try again tomorrow; removing it is always possible.`,
  'photo-google':
    'Your Google photo could not be loaded, so nothing changed. Try again later.',
  'photo-too-big': `That file is over ${MAX_UPLOAD_BYTES / 1024 / 1024} MB, so nothing changed. Choose a smaller photo.`,
  'photo-missing': 'Choose a photo to upload first.',
  'photo-heic':
    'HEIC photos (the iPhone camera format) cannot be used, so nothing changed. Choose a JPEG, PNG or WebP, or export the photo as JPEG first.',
  'photo-type':
    'That file is not a JPEG, PNG or WebP photo, so nothing changed.',
  'photo-pixels':
    'That photo has too many pixels (over 25 megapixels), so nothing changed. Scale it down or choose another.',
  'photo-unreadable':
    'That photo could not be read (it may be damaged), so nothing changed.',
  'photo-busy':
    'The site is busy with other photos right now, so nothing changed. Try again in a moment.',
  'photo-slow':
    'The upload took too long, so nothing changed. Try again on a faster connection, or with a smaller photo.',
};

const SAVED: Record<PhotoSaved, string> = {
  photo: 'Photo updated.',
  'photo-removed': 'Photo removed.',
};

/** The photo error code from a page's `error` query value, or null. */
export function photoError(value: unknown): PhotoError | null {
  return PHOTO_ERRORS.find(code => code === value) ?? null;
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
 * forms for an upload, "Use my Google photo" and "Remove photo", so it works
 * without JavaScript. The upload is a multipart form whose file picker offers
 * JPEG, PNG and WebP; the server checks size and type again. A result comes
 * back as a code in the query and is shown in a status line, an error with
 * `role="alert"`.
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
      <form
        method="post"
        action="/api/account/photo"
        encType="multipart/form-data"
        className="mb-4 space-y-2"
      >
        <label htmlFor="photo-file" className="block font-bold">
          Upload a photo
        </label>
        <p id="photo-file-hint" className="text-sm opacity-70">
          JPEG, PNG or WebP, up to {MAX_UPLOAD_BYTES / 1024 / 1024} MB. The
          centre square is used. Upload only a photo you may use (see the{' '}
          <Link href="/terms" className="underline">
            terms
          </Link>
          ).
        </p>
        <input
          id="photo-file"
          name={UPLOAD_FIELD}
          type="file"
          accept={UPLOAD_ACCEPT}
          required
          aria-describedby="photo-file-hint"
          className="block max-w-md text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border file:border-input file:bg-background file:px-3"
        />
        <Button type="submit" size="lg" className="min-h-11">
          Upload photo
        </Button>
      </form>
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
