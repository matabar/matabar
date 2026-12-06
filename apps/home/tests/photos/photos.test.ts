import {describe, expect, test} from 'bun:test';
import sharp from 'sharp';

import {
  centreCrop,
  encodePhoto,
  MAX_INPUT_PIXELS,
  PHOTO_SIZE,
  PhotoError,
} from '../../lib/photos';

const RED = {r: 255, g: 0, b: 0};
const BLUE = {r: 0, g: 0, b: 255};

/** The EXIF tag that points at the GPS directory (0x8825), little-endian. */
const GPS_POINTER = Buffer.from([0x25, 0x88]);

/**
 * A 200 x 100 JPEG, red on the left and blue on the right, stored with EXIF
 * orientation 6: shown upright it is 100 x 200, red on top, blue below.
 */
async function sidewaysJpeg(gps = false): Promise<Buffer> {
  const half = await sharp({
    create: {width: 100, height: 100, channels: 3, background: BLUE},
  })
    .png()
    .toBuffer();
  let image = sharp({
    create: {width: 200, height: 100, channels: 3, background: RED},
  })
    .composite([{input: half, left: 100, top: 0}])
    .withMetadata({orientation: 6});
  if (gps)
    image = image.withExifMerge({
      IFD3: {GPSLatitudeRef: 'N', GPSLatitude: '52/1 22/1 0/1'},
    });
  return image.jpeg({quality: 95}).toBuffer();
}

/** The colour at (x, y) of an encoded photo. */
async function pixel(photo: Uint8Array, x: number, y: number) {
  const {data, info} = await sharp(photo)
    .raw()
    .toBuffer({resolveWithObject: true});
  const at = (y * info.width + x) * info.channels;
  return {r: data[at] ?? 0, b: data[at + 2] ?? 0};
}

/** Red or blue, whichever the colour is nearer; JPEG and WebP blur the edges. */
const named = ({r, b}: {r: number; b: number}) => (r > b ? 'red' : 'blue');

/** Where the photo is red and blue: its top and bottom centre pixels. */
async function topAndBottom(photo: Uint8Array) {
  return [
    named(await pixel(photo, PHOTO_SIZE / 2, 10)),
    named(await pixel(photo, PHOTO_SIZE / 2, PHOTO_SIZE - 10)),
  ];
}

async function refusal(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(PhotoError);
    return (error as PhotoError).reason;
  }
  throw new Error('the photo was accepted');
}

const solid = (width: number, height: number) =>
  sharp({create: {width, height, channels: 3, background: RED}});

describe('profile photos', () => {
  test('are 256 x 256 WebP with no metadata, GPS EXIF gone', async () => {
    const input = await sidewaysJpeg(true);
    const before = await sharp(input).metadata();
    expect(before.exif?.includes(GPS_POINTER)).toBe(true);

    const photo = await encodePhoto(input);
    const after = await sharp(photo).metadata();
    expect(after.format).toBe('webp');
    expect([after.width, after.height]).toEqual([PHOTO_SIZE, PHOTO_SIZE]);
    expect(after.exif).toBeUndefined();
    expect(after.icc).toBeUndefined();
    expect(after.xmp).toBeUndefined();
    expect(after.orientation).toBeUndefined();
    expect(Buffer.from(photo).includes(GPS_POINTER)).toBe(false);
  });

  test('apply the EXIF orientation before the centre crop', async () => {
    // Upright the image is tall, red over blue; unturned it would be
    // red beside blue.
    expect(await topAndBottom(await encodePhoto(await sidewaysJpeg()))).toEqual(
      ['red', 'blue'],
    );
  });

  test('turn in quarter turns after the orientation', async () => {
    const input = await sidewaysJpeg();
    // A half turn puts blue on top.
    expect(await topAndBottom(await encodePhoto(input, {turns: 2}))).toEqual([
      'blue',
      'red',
    ]);
    // A quarter turn clockwise lays the image down: red right, blue left.
    const quarter = await encodePhoto(input, {turns: 1});
    expect(named(await pixel(quarter, 10, PHOTO_SIZE / 2))).toBe('blue');
    expect(named(await pixel(quarter, PHOTO_SIZE - 10, PHOTO_SIZE / 2))).toBe(
      'red',
    );
  });

  test('crop the square they are given, measured in the upright image', async () => {
    const input = await sidewaysJpeg();
    // The upright image is 100 x 200: the lower square is all blue, and it
    // exists only once the orientation is applied.
    const lower = await encodePhoto(input, {
      crop: {left: 0, top: 100, size: 100},
    });
    expect(await topAndBottom(lower)).toEqual(['blue', 'blue']);
    const upper = await encodePhoto(input, {
      crop: {left: 0, top: 0, size: 100},
    });
    expect(await topAndBottom(upper)).toEqual(['red', 'red']);
  });

  test('refuse a crop that is not a square inside the image', async () => {
    const input = await sidewaysJpeg();
    for (const crop of [
      {left: 0, top: 101, size: 100},
      {left: 1, top: 0, size: 100},
      {left: 0, top: 0, size: 0},
      {left: -1, top: 0, size: 50},
      {left: 0.5, top: 0, size: 50},
    ])
      expect(await refusal(encodePhoto(input, {crop}))).toBe('bad-crop');
    // With a quarter turn the image is 200 x 100, so the lower square is gone.
    expect(
      await refusal(
        encodePhoto(input, {turns: 1, crop: {left: 0, top: 100, size: 100}}),
      ),
    ).toBe('bad-crop');
  });

  describe('with a framing from the cropper', () => {
    // The EXIF-oriented photo is 100 x 200, red over blue, so the cropper
    // measures 100 x 200 and every square is measured after its turn.
    const framed = (
      turns: 0 | 1 | 2 | 3,
      crop: {left: number; top: number; size: number},
      size = {width: 100, height: 200},
    ) => ({framing: {turns, crop, ...size}});
    const colours = async (photo: Uint8Array) => [
      ...(await topAndBottom(photo)),
      named(await pixel(photo, 10, PHOTO_SIZE / 2)),
      named(await pixel(photo, PHOTO_SIZE - 10, PHOTO_SIZE / 2)),
    ];

    test('apply each turn after the EXIF orientation, then the square', async () => {
      const input = await sidewaysJpeg();
      const first = {left: 0, top: 0, size: 100};
      // Unturned: the upper square is red, the lower blue.
      expect(await colours(await encodePhoto(input, framed(0, first)))).toEqual(
        ['red', 'red', 'red', 'red'],
      );
      expect(
        await colours(
          await encodePhoto(input, framed(0, {left: 0, top: 100, size: 100})),
        ),
      ).toEqual(['blue', 'blue', 'blue', 'blue']);
      // A quarter clockwise: 200 x 100, blue left and red right.
      expect(await colours(await encodePhoto(input, framed(1, first)))).toEqual(
        ['blue', 'blue', 'blue', 'blue'],
      );
      expect(
        await colours(
          await encodePhoto(input, framed(1, {left: 100, top: 0, size: 100})),
        ),
      ).toEqual(['red', 'red', 'red', 'red']);
      // A half turn: blue on top.
      expect(await colours(await encodePhoto(input, framed(2, first)))).toEqual(
        ['blue', 'blue', 'blue', 'blue'],
      );
      // Three quarters (a quarter anticlockwise): red left, blue right.
      expect(await colours(await encodePhoto(input, framed(3, first)))).toEqual(
        ['red', 'red', 'red', 'red'],
      );
      // A square across the middle of the half-turned photo: blue over red.
      expect(
        await topAndBottom(
          await encodePhoto(input, framed(2, {left: 0, top: 50, size: 100})),
        ),
      ).toEqual(['blue', 'red']);
    });

    test('use the centre square when the browser measured other dimensions', async () => {
      // A browser that ignored the orientation measures 200 x 100; its
      // lower-right square means nothing in the upright photo.
      const photo = await encodePhoto(
        await sidewaysJpeg(),
        framed(0, {left: 100, top: 0, size: 100}, {width: 200, height: 100}),
      );
      expect(await topAndBottom(photo)).toEqual(['red', 'blue']);
    });

    test('clamp a square that reaches outside the photo', async () => {
      const photo = await encodePhoto(
        await sidewaysJpeg(),
        framed(0, {left: 900, top: 900, size: 900}),
      );
      // Cut to 100 and moved inside: the lower square, all blue.
      expect(await topAndBottom(photo)).toEqual(['blue', 'blue']);
    });

    test('refuse a square under 64 pixels', async () => {
      expect(
        await refusal(
          encodePhoto(
            await sidewaysJpeg(),
            framed(0, {left: 0, top: 0, size: 63}),
          ),
        ),
      ).toBe('small-crop');
    });
  });

  test('accept JPEG, PNG and WebP', async () => {
    for (const format of ['jpeg', 'png', 'webp'] as const) {
      const input = await solid(300, 200).toFormat(format).toBuffer();
      const after = await sharp(await encodePhoto(input)).metadata();
      expect([after.format, after.width, after.height]).toEqual([
        'webp',
        PHOTO_SIZE,
        PHOTO_SIZE,
      ]);
    }
  });

  test('keep the first frame of an animated WebP only', async () => {
    const frame = (background: typeof RED) =>
      sharp({create: {width: 8, height: 8, channels: 3, background}})
        .png()
        .toBuffer();
    const input = await sharp([await frame(RED), await frame(BLUE)], {
      join: {animated: true},
    })
      .webp({loop: 0})
      .toBuffer();
    expect((await sharp(input, {pages: -1}).metadata()).pages).toBe(2);

    const photo = await encodePhoto(input);
    const after = await sharp(photo, {pages: -1}).metadata();
    expect([after.pages ?? 1, after.width, after.height]).toEqual([
      1,
      PHOTO_SIZE,
      PHOTO_SIZE,
    ]);
    expect(await topAndBottom(photo)).toEqual(['red', 'red']);
  });

  test('refuse a 30-megapixel input before decoding it', async () => {
    const input = await solid(6000, 5000).png({compressionLevel: 1}).toBuffer();
    expect(6000 * 5000).toBeGreaterThan(MAX_INPUT_PIXELS);
    expect(await refusal(encodePhoto(input))).toBe('too-large');
  });

  test('refuse other formats and bytes that are no image', async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>',
    );
    const inputs = [
      svg,
      await solid(10, 10).gif().toBuffer(),
      await solid(10, 10).tiff().toBuffer(),
      Buffer.from('not an image at all'),
      (await solid(10, 10).jpeg().toBuffer()).subarray(0, 40),
      new Uint8Array(),
    ];
    for (const input of inputs)
      expect(await refusal(encodePhoto(input))).toBe('unreadable');
  });

  test('queued photos all finish, and a refusal does not stop the next', async () => {
    const good = await solid(40, 30).png().toBuffer();
    const results = await Promise.allSettled([
      encodePhoto(Buffer.from('nope')),
      encodePhoto(good),
      encodePhoto(good, {turns: 3}),
    ]);
    expect(results.map(r => r.status)).toEqual([
      'rejected',
      'fulfilled',
      'fulfilled',
    ]);
  });

  test('the centre crop is the largest centred square', () => {
    expect(centreCrop(300, 200)).toEqual({left: 50, top: 0, size: 200});
    expect(centreCrop(201, 400)).toEqual({left: 0, top: 99, size: 201});
    expect(centreCrop(7, 7)).toEqual({left: 0, top: 0, size: 7});
  });
});
