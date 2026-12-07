import Link from 'next/link';

import {Alert} from '@/components/ui/alert';
import {Button} from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

import {Avatar} from '@/app/_components/avatar';
import type {Profile} from '@/lib/db/types';
import {MIN_CROP_SIZE} from '@/lib/photos/framing';
import {MAX_UPLOAD_BYTES} from '@/lib/photos/upload';
import {PHOTO_CHANGES_PER_DAY, photoSourceOf} from '@/lib/profiles';
import {PhotoUploadForm} from './photo-upload-form';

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
  'photo-framing',
  'photo-small-crop',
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
  'photo-framing':
    'The framing of that photo could not be read, so nothing changed. Reload the page and try again.',
  'photo-small-crop': `That frame holds less than ${MIN_CROP_SIZE} × ${MIN_CROP_SIZE} pixels of the photo, so nothing changed. Zoom out and try again.`,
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
 * JPEG, PNG and WebP; the server checks size and type again. With JavaScript,
 * the upload first opens the cropper (`PhotoUploadForm`). A result comes
 * back as a code in the query and is shown in an alert, an error with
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
    <section id="photo" aria-labelledby="photo-heading">
      <Card>
        <CardHeader>
          <CardTitle id="photo-heading">Photo</CardTitle>
          <CardDescription>
            {describe(profile)} Only you see it.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <Avatar
            displayName={profile.displayName}
            photoVersion={profile.photoVersion ?? null}
            size="lg"
          />
          <PhotoUploadForm
            hint={
              <>
                JPEG, PNG or WebP, up to {MAX_UPLOAD_BYTES / 1024 / 1024} MB.
                You can turn and frame it before it is saved (without
                JavaScript, the centre square is used). Upload only a photo you
                may use (see the{' '}
                <Button variant="link" asChild>
                  <Link href="/terms">terms</Link>
                </Button>
                ).
              </>
            }
          />
        </CardContent>
        <CardFooter className="flex-col items-start gap-4">
          <div className="flex flex-wrap gap-2">
            {canUseGoogle ? (
              <form method="post" action="/api/account/photo/google">
                <Button type="submit" variant="outline">
                  Use my Google photo
                </Button>
              </form>
            ) : null}
            {source !== 'none' ? (
              <form method="post" action="/api/account/photo/remove">
                <Button type="submit" variant="outline">
                  Remove photo
                </Button>
              </form>
            ) : null}
          </div>
          {error !== null ? (
            <Alert variant="destructive">{ERRORS[error]}</Alert>
          ) : saved !== null ? (
            <Alert role="status">{SAVED[saved]}</Alert>
          ) : null}
        </CardFooter>
      </Card>
    </section>
  );
}
