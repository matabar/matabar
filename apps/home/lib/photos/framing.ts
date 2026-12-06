// How a person frames an upload before it is saved (#309): a quarter turn and
// a square, chosen in the account page's cropper and posted with the file.
// Pure arithmetic, with no image library and no Next.js, so the cropper (in
// the browser), the upload handler and `encodePhoto` (on the server) share
// it, and the tests call it directly.

/**
 * Inputs with more pixels than this are refused before they are decoded (the
 * header's dimensions decide). Decoding a 25-megapixel image is the peak
 * memory of the pipeline (docs/apps/home.md, "Profile photos"). Kept here,
 * with no image library, so the cropper can post a larger photo unframed.
 */
export const MAX_INPUT_PIXELS = 25_000_000;

/** Clockwise quarter turns applied after the EXIF orientation. */
export type QuarterTurns = 0 | 1 | 2 | 3;

/**
 * A square in the turned image (after the EXIF orientation and the quarter
 * turns), in whole pixels.
 */
export interface Crop {
  left: number;
  top: number;
  size: number;
}

/**
 * What the cropper posts: the turn, the square in the turned image, and the
 * width and height it measured of the photo after the EXIF orientation and
 * before the turn. The server checks those against its own reading of the
 * file, so a browser that read the photo differently gets the centre square.
 */
export interface Framing {
  turns: QuarterTurns;
  crop: Crop;
  width: number;
  height: number;
}

/**
 * The smallest square a framing may choose, in pixels of the photo: smaller
 * would be scaled up more than four times into the 256 x 256 photo. A photo
 * whose short side is smaller can still use its whole short side.
 */
export const MIN_CROP_SIZE = 64;

/** The form fields of a framing, as the cropper posts them. */
export const FRAMING_FIELDS = {
  rotate: 'rotate',
  cropX: 'cropX',
  cropY: 'cropY',
  cropSize: 'cropSize',
  width: 'width',
  height: 'height',
} as const;

/** The largest value a framing field may hold; no photo is this wide. */
const MAX_FIELD_VALUE = 1_000_000_000;

/** The centre square of a `width` x `height` image. */
export function centreCrop(width: number, height: number): Crop {
  const size = Math.min(width, height);
  return {
    left: Math.floor((width - size) / 2),
    top: Math.floor((height - size) / 2),
    size,
  };
}

/** The width and height of a `width` x `height` image after `turns`. */
export function turnedSize(
  width: number,
  height: number,
  turns: QuarterTurns,
): {width: number; height: number} {
  return turns % 2 === 1 ? {width: height, height: width} : {width, height};
}

/** The smallest square of an image whose short side is `shortSide`. */
export const minCropSize = (shortSide: number) =>
  Math.min(MIN_CROP_SIZE, shortSide);

const clamp = (value: number, low: number, high: number) =>
  Math.min(Math.max(value, low), high);

/**
 * The framing fields of an upload form: null when none is sent (an upload
 * without JavaScript, which gets the centre square), 'invalid' when some are
 * missing, any is sent twice or as a file, any is not a whole decimal number
 * of at most 10 digits and at most 1e9, or `rotate` is not 0, 90, 180 or 270.
 * Values up to 1e9 that fall outside the photo are left to
 * {@link resolveFraming}, which clamps them.
 */
export function parseFraming(form: FormData): Framing | null | 'invalid' {
  const raw = Object.values(FRAMING_FIELDS).map(name => form.getAll(name));
  if (raw.every(values => values.length === 0)) return null;
  const numbers: number[] = [];
  for (const values of raw) {
    const [value] = values;
    if (values.length !== 1 || typeof value !== 'string') return 'invalid';
    if (!/^\d{1,10}$/.test(value)) return 'invalid';
    const number = Number(value);
    if (number > MAX_FIELD_VALUE) return 'invalid';
    numbers.push(number);
  }
  const [rotate, left, top, size, width, height] = numbers as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  if (rotate % 90 !== 0 || rotate > 270) return 'invalid';
  return {
    turns: (rotate / 90) as QuarterTurns,
    crop: {left, top, size},
    width,
    height,
  };
}

/** Why a framing cannot be used. */
export type FramingRefusal = 'small-crop';

/**
 * The square to cut from a photo that measures `width` x `height` after its
 * EXIF orientation (before the turn), for a parsed `framing`:
 *
 * - the centre square of the turned photo when the framing measured other
 *   dimensions (the browser read the photo differently, so its square does
 *   not mean the same pixels);
 * - 'small-crop' when the square is under {@link MIN_CROP_SIZE} (or the
 *   photo's short side, when that is smaller);
 * - otherwise the square, cut to the short side and moved inside the photo.
 */
export function resolveFraming(
  framing: Framing,
  width: number,
  height: number,
): Crop | FramingRefusal {
  const turned = turnedSize(width, height, framing.turns);
  if (framing.width !== width || framing.height !== height)
    return centreCrop(turned.width, turned.height);
  const shortSide = Math.min(turned.width, turned.height);
  if (framing.crop.size < minCropSize(shortSide)) return 'small-crop';
  const size = Math.min(framing.crop.size, shortSide);
  return {
    left: clamp(framing.crop.left, 0, turned.width - size),
    top: clamp(framing.crop.top, 0, turned.height - size),
    size,
  };
}

/**
 * The cropper's view of a photo: its size after the EXIF orientation, the
 * turn, and the square, whose centre and side may be fractions of a pixel
 * while it moves. {@link toFraming} rounds it for the form.
 */
export interface View {
  width: number;
  height: number;
  turns: QuarterTurns;
  /** The square's centre in the turned photo. */
  x: number;
  y: number;
  size: number;
}

/** The largest square: the short side of the turned photo. */
const maxSize = (view: View) => {
  const turned = turnedSize(view.width, view.height, view.turns);
  return Math.min(turned.width, turned.height);
};

/**
 * How far the cropper may zoom: up to the smallest square, so the frame
 * never shows less than {@link MIN_CROP_SIZE} pixels, and at 1 the frame
 * holds the whole short side, so it never leaves the photo.
 */
export const maxZoom = (view: View) =>
  maxSize(view) / minCropSize(maxSize(view));

/** The zoom of a view: 1 for the largest square. */
export const zoomOf = (view: View) => maxSize(view) / view.size;

/** The view moved and sized so that its square lies inside the photo. */
export function clampView(view: View): View {
  const turned = turnedSize(view.width, view.height, view.turns);
  const largest = Math.min(turned.width, turned.height);
  const size = clamp(view.size, minCropSize(largest), largest);
  const half = size / 2;
  return {
    ...view,
    size,
    x: clamp(view.x, half, turned.width - half),
    y: clamp(view.y, half, turned.height - half),
  };
}

/** The first view of a photo: no turn, the centre square. */
export function initialView(width: number, height: number): View {
  const size = Math.min(width, height);
  return {width, height, turns: 0, x: width / 2, y: height / 2, size};
}

/**
 * The view turned a quarter clockwise (`direction` 1) or anticlockwise (-1),
 * keeping the same part of the photo in the square.
 */
export function turnView(view: View, direction: 1 | -1): View {
  const turned = turnedSize(view.width, view.height, view.turns);
  const turns = ((view.turns + direction + 4) % 4) as QuarterTurns;
  // A point (x, y) of the turned photo, turned once more: clockwise it goes
  // to (height - y, x), anticlockwise to (y, width - x).
  const [x, y] =
    direction === 1
      ? [turned.height - view.y, view.x]
      : [view.y, turned.width - view.x];
  return clampView({...view, turns, x, y});
}

/**
 * The view zoomed to `zoom`, keeping the point (`atX`, `atY`) of the turned
 * photo where it is in the frame (the square's centre by default).
 */
export function zoomView(
  view: View,
  zoom: number,
  atX = view.x,
  atY = view.y,
): View {
  const size = maxSize(view) / clamp(zoom, 1, maxZoom(view));
  const ratio = size / view.size;
  return clampView({
    ...view,
    size,
    x: atX + (view.x - atX) * ratio,
    y: atY + (view.y - atY) * ratio,
  });
}

/** The view moved by (`dx`, `dy`) pixels of the turned photo. */
export const panView = (view: View, dx: number, dy: number): View =>
  clampView({...view, x: view.x + dx, y: view.y + dy});

/** The framing the cropper posts for a view, in whole pixels. */
export function toFraming(view: View): Framing {
  const turned = turnedSize(view.width, view.height, view.turns);
  const size = clamp(
    Math.round(view.size),
    1,
    Math.min(turned.width, turned.height),
  );
  return {
    turns: view.turns,
    crop: {
      left: clamp(Math.round(view.x - view.size / 2), 0, turned.width - size),
      top: clamp(Math.round(view.y - view.size / 2), 0, turned.height - size),
      size,
    },
    width: view.width,
    height: view.height,
  };
}

/** A framing as its form fields' values. */
export function framingFields(framing: Framing): Record<string, string> {
  return {
    [FRAMING_FIELDS.rotate]: String(framing.turns * 90),
    [FRAMING_FIELDS.cropX]: String(framing.crop.left),
    [FRAMING_FIELDS.cropY]: String(framing.crop.top),
    [FRAMING_FIELDS.cropSize]: String(framing.crop.size),
    [FRAMING_FIELDS.width]: String(framing.width),
    [FRAMING_FIELDS.height]: String(framing.height),
  };
}
