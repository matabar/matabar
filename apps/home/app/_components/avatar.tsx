import {
  Avatar as AvatarRoot,
  AvatarFallback,
  AvatarImage,
} from '@/components/ui/avatar';
import {initialsOf} from '@/lib/profiles';

/** The address of the signed-in person's own photo at `version`. */
export const photoAddress = (version: number) =>
  `/api/account/photo?v=${version}`;

/**
 * The profile photo, or the initials of the display name when there is none,
 * in the shadcn Avatar at one of its stock sizes. Both are decoration beside
 * the name, which is always shown as text: the photo has an empty `alt` and
 * the initials are `aria-hidden`, so a screen reader reads the name once.
 */
export function Avatar({
  displayName,
  photoVersion,
  size,
}: {
  displayName: string;
  photoVersion: number | null;
  size?: 'default' | 'sm' | 'lg';
}) {
  return (
    <AvatarRoot size={size}>
      {photoVersion !== null && (
        <AvatarImage src={photoAddress(photoVersion)} alt="" />
      )}
      <AvatarFallback aria-hidden="true">
        {initialsOf(displayName)}
      </AvatarFallback>
    </AvatarRoot>
  );
}
