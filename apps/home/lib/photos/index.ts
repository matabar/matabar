// The one path from any photo input to the stored profile photo: decode, apply
// the EXIF orientation, turn in quarter turns, crop a square (the centre one
// by default), and encode a 256 x 256 WebP with no metadata. Uploads and
// Google photos both go through `encodePhoto` (#307, #308, #309); nothing else
// in the app touches `sharp`. Independent of Next.js so the tests can call it.
import sharp from 'sharp';

import {
  centreCrop,
  resolveFraming,
  type Crop,
  type Framing,
  type QuarterTurns,
} from './framing';

export {centreCrop, type Crop, type Framing, type QuarterTurns};

/** The stored photo's width and height in pixels. */
export const PHOTO_SIZE = 256;

/**
 * Inputs with more pixels than this are refused before they are decoded (the
 * header's dimensions decide). Decoding a 25-megapixel image is the peak
 * memory of the pipeline (docs/apps/home.md, "Profile photos").
 */
export const MAX_INPUT_PIXELS = 25_000_000;

/** The libvips loaders left on: JPEG, PNG and WebP, from memory only. */
const ALLOWED_LOADERS = [
  'VipsForeignLoadJpegBuffer',
  'VipsForeignLoadPngBuffer',
  'VipsForeignLoadWebpBuffer',
];

// Once per process, before any image: libvips keeps no cache of decoded
// images or operations (each photo is seen once), runs one thread per image,
// and loads no format but the three above, so SVG, PDF, TIFF, HEIF, GIF and
// the rest never reach a decoder whatever the bytes claim.
sharp.cache(false);
sharp.concurrency(1);
sharp.block({operation: ['VipsForeignLoad']});
sharp.unblock({operation: ALLOWED_LOADERS});

export interface PhotoOptions {
  turns?: QuarterTurns;
  /** The centre square of the turned image when left out. */
  crop?: Crop;
  /**
   * A person's framing of an upload (lib/photos/framing.ts): its turn and
   * square replace `turns` and `crop`, after `resolveFraming` checks them
   * against the photo's own dimensions.
   */
  framing?: Framing;
}

export type PhotoErrorReason =
  /** Not a JPEG, PNG or WebP, or bytes the decoder refused. */
  | 'unreadable'
  /** More than {@link MAX_INPUT_PIXELS} pixels. */
  | 'too-large'
  /** The crop is not a square inside the turned image. */
  | 'bad-crop'
  /** A framing's square is under `MIN_CROP_SIZE` pixels. */
  | 'small-crop';

/** Why a photo was refused; the message names the reason only. */
export class PhotoError extends Error {
  constructor(readonly reason: PhotoErrorReason) {
    super(`photo: ${reason}`);
  }
}

// One photo at a time per instance: each call waits for the one before it,
// so the instance's memory holds at most one decoded image.
let queue: Promise<unknown> = Promise.resolve();

function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  const result = queue.then(work, work);
  queue = result.catch(() => undefined);
  return result;
}

/** A sharp pipeline over `input` with the limits every photo gets. */
const load = (input: Uint8Array) =>
  sharp(input, {
    limitInputPixels: MAX_INPUT_PIXELS,
    // The first frame of an animated WebP or PNG only.
    pages: 1,
    animated: false,
    failOn: 'warning',
  });

/** The pixel-limit refusal, as libvips words it through sharp. */
const isPixelLimit = (error: unknown) =>
  error instanceof Error && /pixel limit/i.test(error.message);

const isWhole = (value: number) => Number.isSafeInteger(value) && value >= 0;

/** True when `crop` is a square of at least one pixel inside the image. */
function fits(crop: Crop, width: number, height: number): boolean {
  return (
    isWhole(crop.left) &&
    isWhole(crop.top) &&
    isWhole(crop.size) &&
    crop.size > 0 &&
    crop.left + crop.size <= width &&
    crop.top + crop.size <= height
  );
}

async function encode(
  input: Uint8Array,
  options: PhotoOptions,
): Promise<Uint8Array> {
  let {turns = 0, crop} = options;
  let width: number;
  let height: number;
  try {
    // The header only: the size after the EXIF orientation, which the crop
    // is measured in, and the format, which must be one of the three.
    const metadata = await load(input).metadata();
    ({width, height} = metadata.autoOrient);
  } catch (error) {
    throw new PhotoError(isPixelLimit(error) ? 'too-large' : 'unreadable');
  }
  if (width * height > MAX_INPUT_PIXELS) throw new PhotoError('too-large');
  if (options.framing) {
    // Measured before the turn, like the framing's own width and height.
    const framed = resolveFraming(options.framing, width, height);
    if (framed === 'small-crop') throw new PhotoError('small-crop');
    ({turns} = options.framing);
    crop = framed;
  }
  if (turns % 2 === 1) [width, height] = [height, width];
  const square = crop ?? centreCrop(width, height);
  if (!fits(square, width, height)) throw new PhotoError('bad-crop');

  try {
    // Orientation, then the turns, then the crop: sharp applies them in the
    // order called. No `keepMetadata`, `keepExif` or `keepIccProfile`, so the
    // WebP holds pixels only (colours converted to sRGB).
    const output = await load(input)
      .autoOrient()
      .rotate(turns * 90)
      .extract({
        left: square.left,
        top: square.top,
        width: square.size,
        height: square.size,
      })
      .resize(PHOTO_SIZE, PHOTO_SIZE, {fit: 'fill'})
      .webp({quality: 82, effort: 4})
      .toBuffer();
    return new Uint8Array(output);
  } catch (error) {
    throw new PhotoError(isPixelLimit(error) ? 'too-large' : 'unreadable');
  }
}

/**
 * Re-encodes a JPEG, PNG or WebP as the stored photo: a 256 x 256 WebP with no
 * metadata. Calls on one instance run one after another. Throws
 * {@link PhotoError} for an input it refuses.
 */
export function encodePhoto(
  input: Uint8Array,
  options: PhotoOptions = {},
): Promise<Uint8Array> {
  return oneAtATime(() => encode(input, options));
}
