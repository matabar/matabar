import {initialsOf} from '@/lib/profiles';

/** The address of the signed-in person's own photo at `version`. */
export const photoAddress = (version: number) =>
  `/api/account/photo?v=${version}`;

/**
 * The profile photo, round, at `size` CSS pixels, or the initials of the
 * display name when there is none. Both are decoration beside the name, which
 * is always shown as text: the photo has an empty `alt` and the initials are
 * `aria-hidden`, so a screen reader reads the name once.
 */
export function Avatar({
  displayName,
  photoVersion,
  size,
}: {
  displayName: string;
  photoVersion: number | null;
  size: number;
}) {
  if (photoVersion !== null)
    return (
      // A plain <img>: next/image is a client component that would add about
      // 5 kB of JavaScript to every page, and the photo is already 256 px
      // WebP, so there is nothing to optimise.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoAddress(photoVersion)}
        alt=""
        width={size}
        height={size}
        decoding="async"
        className="shrink-0 rounded-full"
      />
    );
  return (
    <span
      aria-hidden="true"
      style={{width: size, height: size, fontSize: size * 0.4}}
      className="inline-flex shrink-0 select-none items-center justify-center rounded-full bg-secondary font-bold text-secondary-foreground"
    >
      {initialsOf(displayName)}
    </span>
  );
}
