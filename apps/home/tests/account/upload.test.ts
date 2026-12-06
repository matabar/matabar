import {describe, expect, test} from 'bun:test';
import sharp from 'sharp';

import {signIn, uploadAccountPhoto} from '../../lib/account';
import {memoryDatabase, type MemoryDatabase} from '../../lib/db/memory';
import type {Photo, Profile} from '../../lib/db/types';
import type {Fetch} from '../../lib/photos/google';
import {encodePhoto} from '../../lib/photos';
import {framingFields} from '../../lib/photos/framing';
import {
  MAX_UPLOAD_BODY_BYTES,
  MAX_UPLOAD_BYTES,
  MAX_UPLOADS_IN_FLIGHT,
  UPLOAD_FIELD,
} from '../../lib/photos/upload';
import {PHOTO_CHANGES_PER_DAY} from '../../lib/profiles';
import {
  deps,
  fakeToolkit,
  NOW,
  nowSeconds,
  origin,
  sessionCookieFor,
  withCookie,
} from './fixture';

/** A one-colour image of `width` x `height`. */
const create = (width: number, height: number) =>
  sharp({
    create: {width, height, channels: 3, background: {r: 200, g: 0, b: 0}},
  });

const JPEG = new Uint8Array(await create(300, 200).jpeg().toBuffer());
const PNG = new Uint8Array(await create(300, 200).png().toBuffer());
const WEBP = new Uint8Array(await create(300, 200).webp().toBuffer());
/** 6000 x 5000: 30 megapixels, a small file (one colour compresses well). */
const HUGE = new Uint8Array(
  await create(6000, 5000).png({compressionLevel: 9}).toBuffer(),
);
/** The first bytes of an iPhone photo: an `ftyp` box with the `heic` brand. */
const HEIC = new Uint8Array([
  0,
  0,
  0,
  0x18,
  ...new TextEncoder().encode('ftypheic'),
  0,
  0,
  0,
  0,
  ...new TextEncoder().encode('mif1heic'),
]);
/** A text file renamed to `photo.jpg` and declared `image/jpeg`. */
const RENAMED = new TextEncoder().encode('not a photo, only some text\n');

const GOOGLE_PHOTO = 'https://lh3.googleusercontent.com/a/photo=s96-c';

/** One account with a profile whose source is Google. */
function world() {
  const db = memoryDatabase();
  const toolkit = fakeToolkit();
  toolkit.record = {disabled: false, googlePhotoUrl: GOOGLE_PHOTO};
  const logs: string[] = [];
  const google: Fetch = async () => new Response(JPEG);
  const d = {...deps(toolkit, logs, {db}), googlePhoto: {fetch: google}};
  const profile: Profile = {
    displayName: 'Ada',
    createdAt: NOW,
    updatedAt: NOW,
  };
  return {db, toolkit, logs, d, profile};
}

async function seed(db: MemoryDatabase, profile: Profile) {
  await db.profiles.set('uid-1', profile);
}

const profileOf = (db: MemoryDatabase) =>
  db.dump().profiles['uid-1'] as Profile | undefined;
const photoOf = (db: MemoryDatabase) =>
  db.dump().photos['uid-1'] as Photo | undefined;

const browser = async () => withCookie(await sessionCookieFor(nowSeconds - 60));

/** The upload form as a browser posts it, with `bytes` as the file. */
async function uploadPost(
  bytes: Uint8Array<ArrayBuffer>,
  {
    name = 'photo.jpg',
    type = 'image/jpeg',
    headers = {},
    fields = {},
  }: {
    name?: string;
    type?: string;
    headers?: Record<string, string>;
    /** Other form fields, such as the cropper's framing. */
    fields?: Record<string, string>;
  } = {},
) {
  const form = new FormData();
  form.set(UPLOAD_FIELD, new File([bytes], name, {type}));
  for (const [field, value] of Object.entries(fields)) form.set(field, value);
  return new Request(`${origin}/api/account/photo`, {
    method: 'POST',
    headers: {origin, ...(await browser()), ...headers},
    body: form,
  });
}

/** Where the answer sends the browser, relative to the site. */
const location = (response: Response) =>
  response.headers.get('location')?.replace(origin, '');

describe('an upload is stored', () => {
  for (const [kind, bytes] of [
    ['JPEG', JPEG],
    ['PNG', PNG],
    ['WebP', WEBP],
  ] as const)
    test(`a ${kind} becomes the 256 x 256 WebP, source upload, counted`, async () => {
      const {db, d, profile} = world();
      await seed(db, profile);
      const response = await uploadAccountPhoto(await uploadPost(bytes), d);
      expect(response.status).toBe(303);
      expect(location(response)).toBe('/account?saved=photo#photo');
      const photo = photoOf(db);
      const meta = await sharp(photo!.bytes).metadata();
      expect([meta.format, meta.width, meta.height]).toEqual([
        'webp',
        256,
        256,
      ]);
      expect(profileOf(db)).toMatchObject({
        photoSource: 'upload',
        photoVersion: photo!.version,
        photoChanges: {day: '2026-12-03', count: 1},
      });
    });

  test('the type comes from the bytes, not the name or the declared type', async () => {
    const {db, d, profile} = world();
    await seed(db, profile);
    const response = await uploadAccountPhoto(
      await uploadPost(PNG, {name: 'notes.txt', type: 'text/plain'}),
      d,
    );
    expect(location(response)).toBe('/account?saved=photo#photo');
  });

  test('with the cropper’s framing, its turn and square are used', async () => {
    const {db, d, profile} = world();
    await seed(db, profile);
    // 300 x 200, left half red and right half blue; turned a quarter
    // clockwise it is 200 x 300, red over blue, and the lowest 150 px square
    // is all blue.
    const halves = new Uint8Array(
      await create(300, 200)
        .composite([
          {
            input: await sharp({
              create: {
                width: 150,
                height: 200,
                channels: 3,
                background: {r: 0, g: 0, b: 255},
              },
            })
              .png()
              .toBuffer(),
            left: 150,
            top: 0,
          },
        ])
        .png()
        .toBuffer(),
    );
    const fields = framingFields({
      turns: 1,
      crop: {left: 25, top: 150, size: 150},
      width: 300,
      height: 200,
    });
    const response = await uploadAccountPhoto(
      await uploadPost(halves, {name: 'p.png', type: 'image/png', fields}),
      d,
    );
    expect(location(response)).toBe('/account?saved=photo#photo');
    const {data} = await sharp(photoOf(db)!.bytes)
      .raw()
      .toBuffer({resolveWithObject: true});
    // Every pixel blue: the centre square would have been half red.
    for (let at = 0; at < data.length; at += 3) {
      expect(data[at]!).toBeLessThan(60);
      expect(data[at + 2]!).toBeGreaterThan(190);
    }
  });

  test('without the framing fields (no JavaScript) the centre square is used', async () => {
    const {db, d, profile} = world();
    let options: unknown = 'not called';
    const spy = {
      ...d,
      encodePhoto: async (bytes: Uint8Array, given?: unknown) => {
        options = given;
        return encodePhoto(bytes);
      },
    };
    await seed(db, profile);
    await uploadAccountPhoto(await uploadPost(JPEG), spy);
    expect(options).toEqual({});
  });

  test('a sign-in never replaces it with the Google photo', async () => {
    const {db, d, toolkit, profile} = world();
    await seed(db, profile);
    await uploadAccountPhoto(await uploadPost(PNG), d);
    const uploaded = photoOf(db);
    const cookie = await sessionCookieFor(nowSeconds - 1);
    toolkit.createSessionCookie = async () => cookie;
    await signIn(
      new Request(`${origin}/api/session`, {
        method: 'POST',
        headers: {origin, 'content-type': 'application/json'},
        body: JSON.stringify({idToken: 'id-token'}),
      }),
      d,
    );
    expect(photoOf(db)).toEqual(uploaded!);
    expect(profileOf(db)?.photoSource).toBe('upload');
  });
});

describe('an upload is refused with its reason, and nothing changes', () => {
  const refused = async (request: Request, code: string) => {
    const {db, d, logs, profile} = world();
    await seed(db, profile);
    const response = await uploadAccountPhoto(request, d);
    expect(response.status).toBe(303);
    expect(location(response)).toBe(`/account?error=${code}#photo`);
    expect(photoOf(db)).toBeUndefined();
    expect(profileOf(db)).toEqual(profile);
    return logs;
  };

  test('HEIC, by its own message', async () => {
    const logs = await refused(
      await uploadPost(HEIC, {name: 'IMG_0001.HEIC', type: 'image/heic'}),
      'photo-heic',
    );
    expect(logs).toEqual(['photo upload: heic']);
  });

  test('a renamed non-image', async () => {
    await refused(await uploadPost(RENAMED), 'photo-type');
  });

  test('a 30-megapixel image', async () => {
    const logs = await refused(
      await uploadPost(HUGE, {name: 'big.png', type: 'image/png'}),
      'photo-pixels',
    );
    expect(logs).toEqual(['photo upload: too-large']);
  });

  test('a damaged JPEG', async () => {
    await refused(await uploadPost(JPEG.slice(0, 200)), 'photo-unreadable');
  });

  test('no file chosen', async () => {
    await refused(await uploadPost(new Uint8Array()), 'photo-missing');
    await refused(
      new Request(`${origin}/api/account/photo`, {
        method: 'POST',
        headers: {origin, ...(await browser())},
        body: new URLSearchParams({photo: 'text'}),
      }),
      'photo-missing',
    );
  });

  test('forged framing fields', async () => {
    const fields = framingFields({
      turns: 0,
      crop: {left: 0, top: 0, size: 100},
      width: 300,
      height: 200,
    });
    const logs = await refused(
      await uploadPost(JPEG, {fields: {...fields, rotate: '45'}}),
      'photo-framing',
    );
    expect(logs).toEqual(['photo upload: framing']);
    await refused(
      await uploadPost(JPEG, {fields: {...fields, cropX: '-5'}}),
      'photo-framing',
    );
    const partial = {...fields};
    delete partial.cropSize;
    await refused(await uploadPost(JPEG, {fields: partial}), 'photo-framing');
  });

  test('a framed square under 64 pixels', async () => {
    const logs = await refused(
      await uploadPost(JPEG, {
        fields: framingFields({
          turns: 0,
          crop: {left: 0, top: 0, size: 63},
          width: 300,
          height: 200,
        }),
      }),
      'photo-small-crop',
    );
    expect(logs).toEqual(['photo upload: small-crop']);
  });

  test('a file over 10 MiB', async () => {
    const big = new Uint8Array(MAX_UPLOAD_BYTES + 1);
    big.set(JPEG);
    await refused(await uploadPost(big), 'photo-too-big');
  });
});

describe('the size limit is kept while reading', () => {
  /**
   * A multipart body that never ends on its own, sent without a length (as a
   * chunked body), counting the bytes the server pulled.
   */
  function endless(declared?: number) {
    const boundary = 'x-boundary';
    const head = new TextEncoder().encode(
      `--${boundary}\r\nContent-Disposition: form-data; name="${UPLOAD_FIELD}"; filename="a.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`,
    );
    const chunk = new Uint8Array(64 * 1024).fill(0xff);
    const sent = {bytes: 0, cancelled: false};
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(head);
        sent.bytes += head.byteLength;
      },
      pull(controller) {
        controller.enqueue(chunk);
        sent.bytes += chunk.byteLength;
      },
      cancel() {
        sent.cancelled = true;
      },
    });
    return {
      sent,
      request: async () =>
        new Request(`${origin}/api/account/photo`, {
          method: 'POST',
          headers: {
            origin,
            ...(await browser()),
            'content-type': `multipart/form-data; boundary=${boundary}`,
            ...(declared === undefined
              ? {}
              : {'content-length': String(declared)}),
          },
          body,
          // @ts-expect-error: a streamed request body needs `duplex`.
          duplex: 'half',
        }),
    };
  }

  test('a chunked body stops being read just past the limit', async () => {
    const {db, d, profile} = world();
    await seed(db, profile);
    const {sent, request} = endless();
    const response = await uploadAccountPhoto(await request(), d);
    expect(location(response)).toBe('/account?error=photo-too-big#photo');
    expect(sent.cancelled).toBe(true);
    expect(sent.bytes).toBeLessThan(MAX_UPLOAD_BODY_BYTES + 256 * 1024);
    expect(photoOf(db)).toBeUndefined();
  });

  test('a declared length over the limit is refused before reading', async () => {
    const {db, d, profile} = world();
    await seed(db, profile);
    const {sent, request} = endless(MAX_UPLOAD_BODY_BYTES + 1);
    const response = await uploadAccountPhoto(await request(), d);
    expect(location(response)).toBe('/account?error=photo-too-big#photo');
    expect(sent.cancelled).toBe(true);
    expect(sent.bytes).toBeLessThan(256 * 1024);
  });

  test('the daily limit is checked before the body is read', async () => {
    const {db, d, profile} = world();
    await seed(db, {
      ...profile,
      photoChanges: {day: '2026-12-03', count: PHOTO_CHANGES_PER_DAY},
    });
    let encoded = 0;
    const counted = {
      ...d,
      encodePhoto: async (bytes: Uint8Array) => {
        encoded++;
        return bytes;
      },
    };
    const {sent, request} = endless();
    const response = await uploadAccountPhoto(await request(), counted);
    expect(location(response)).toBe('/account?error=photo-limit#photo');
    expect(encoded).toBe(0);
    // The rest is dropped unparsed (so the browser gets the answer), and
    // never more than the limit.
    expect(sent.cancelled).toBe(true);
    expect(sent.bytes).toBeLessThan(MAX_UPLOAD_BODY_BYTES + 256 * 1024);
  });
});

describe('uploads in flight are limited per instance', () => {
  test('one more than the limit is refused before its body is read', async () => {
    const {db, d, logs, profile} = world();
    await seed(db, profile);
    let finish = () => {};
    const held = new Promise<void>(resolve => {
      finish = resolve;
    });
    const slow = {
      ...d,
      encodePhoto: async (bytes: Uint8Array) => {
        await held;
        return encodePhoto(bytes);
      },
    };
    const running = await Promise.all(
      Array.from({length: MAX_UPLOADS_IN_FLIGHT}, () => uploadPost(JPEG)),
    ).then(requests =>
      requests.map(request => uploadAccountPhoto(request, slow)),
    );
    // Let the running uploads reach the held encode.
    await new Promise(resolve => setTimeout(resolve, 20));

    const extra = await uploadAccountPhoto(await uploadPost(PNG), slow);
    expect(location(extra)).toBe('/account?error=photo-busy#photo');
    expect(logs).toContain('photo upload: busy');

    finish();
    for (const response of await Promise.all(running))
      expect(location(response)).toBe('/account?saved=photo#photo');
    // The places are given back, refused or not.
    const after = await uploadAccountPhoto(await uploadPost(PNG), d);
    expect(location(after)).toBe('/account?saved=photo#photo');
  });

  /** A multipart upload request whose body is `body`, sent without a length. */
  const streamed = async (body: ReadableStream<Uint8Array>) =>
    new Request(`${origin}/api/account/photo`, {
      method: 'POST',
      headers: {
        origin,
        ...(await browser()),
        'content-type': 'multipart/form-data; boundary=x-boundary',
      },
      body,
      // @ts-expect-error: a streamed request body needs `duplex`.
      duplex: 'half',
    });

  test('a body that trickles in gives its place up at the deadline', async () => {
    const {db, d, logs, profile} = world();
    await seed(db, profile);
    const trickle = () =>
      new ReadableStream<Uint8Array>({
        async pull(controller) {
          await new Promise(resolve => setTimeout(resolve, 10));
          controller.enqueue(new Uint8Array(1));
        },
      });
    const quick = {...d, uploadTimeoutMs: 50};
    const slow = await Promise.all(
      Array.from({length: MAX_UPLOADS_IN_FLIGHT}, async () =>
        uploadAccountPhoto(await streamed(trickle()), quick),
      ),
    );
    for (const response of slow)
      expect(location(response)).toBe('/account?error=photo-slow#photo');
    expect(logs).toContain('photo upload: slow');
    const after = await uploadAccountPhoto(await uploadPost(JPEG), d);
    expect(location(after)).toBe('/account?saved=photo#photo');
  });

  test('a body that is not a multipart form is cancelled unread', async () => {
    const {db, d, profile} = world();
    await seed(db, profile);
    let cancelled = 0;
    for (let i = 0; i <= MAX_UPLOADS_IN_FLIGHT; i++) {
      // Trickles forever; only a cancel ends it.
      const body = new ReadableStream<Uint8Array>({
        async pull(controller) {
          await new Promise(resolve => setTimeout(resolve, 10));
          controller.enqueue(new Uint8Array(1));
        },
        cancel() {
          cancelled++;
        },
      });
      const request = new Request(`${origin}/api/account/photo`, {
        method: 'POST',
        headers: {
          origin,
          ...(await browser()),
          'content-type': 'application/x-www-form-urlencoded',
        },
        body,
        // @ts-expect-error: a streamed request body needs `duplex`.
        duplex: 'half',
      });
      const response = await uploadAccountPhoto(request, d);
      expect(location(response)).toBe('/account?error=photo-missing#photo');
    }
    expect(cancelled).toBe(MAX_UPLOADS_IN_FLIGHT + 1);
    const after = await uploadAccountPhoto(await uploadPost(JPEG), d);
    expect(location(after)).toBe('/account?saved=photo#photo');
  });

  test('a browser that stops sending is no 502 and gives its place back', async () => {
    const {db, d, logs, profile} = world();
    await seed(db, profile);
    for (let i = 0; i <= MAX_UPLOADS_IN_FLIGHT; i++) {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(4));
          controller.error(new Error('connection reset'));
        },
      });
      const response = await uploadAccountPhoto(await streamed(body), d);
      expect(response.status).toBe(303);
    }
    expect(logs).toContain('photo upload: aborted');
    expect(logs.some(line => line.startsWith('account:'))).toBe(false);
    const after = await uploadAccountPhoto(await uploadPost(JPEG), d);
    expect(location(after)).toBe('/account?saved=photo#photo');
  });

  test('a refused upload gives its place back', async () => {
    const {db, d, profile} = world();
    await seed(db, profile);
    for (let i = 0; i <= MAX_UPLOADS_IN_FLIGHT; i++)
      await uploadAccountPhoto(await uploadPost(RENAMED), d);
    const response = await uploadAccountPhoto(await uploadPost(JPEG), d);
    expect(location(response)).toBe('/account?saved=photo#photo');
  });
});

describe('the account checks come first', () => {
  test('a cross-site post is refused', async () => {
    const {db, d, profile} = world();
    await seed(db, profile);
    const response = await uploadAccountPhoto(
      await uploadPost(JPEG, {headers: {origin: 'https://evil.example'}}),
      d,
    );
    expect(response.status).toBe(403);
    expect(photoOf(db)).toBeUndefined();
  });

  test('without a session it goes to the login page', async () => {
    const {db, d, profile} = world();
    await seed(db, profile);
    const form = new FormData();
    form.set(UPLOAD_FIELD, new File([JPEG], 'a.jpg'));
    const response = await uploadAccountPhoto(
      new Request(`${origin}/api/account/photo`, {
        method: 'POST',
        headers: {origin},
        body: form,
      }),
      d,
    );
    expect(location(response)).toBe('/login');
    expect(photoOf(db)).toBeUndefined();
  });

  test('without a profile it goes to the welcome step', async () => {
    const {db, d} = world();
    const response = await uploadAccountPhoto(await uploadPost(JPEG), d);
    expect(location(response)).toStartWith('/account/welcome?');
    expect(photoOf(db)).toBeUndefined();
  });

  test('a deletion that starts during the upload wins', async () => {
    const {db, d, toolkit, profile} = world();
    await seed(db, profile);
    const racing = {
      ...d,
      // The deletion's first step lands while the photo is being encoded.
      encodePhoto: async (bytes: Uint8Array) => {
        await db.profiles.set('uid-1', {deleting: true});
        return bytes;
      },
    };
    const response = await uploadAccountPhoto(await uploadPost(JPEG), racing);
    expect(location(response)).toBe('/?deleted=1');
    expect(photoOf(db)).toBeUndefined();
    expect(toolkit.deleted).toEqual(['uid-1']);
  });

  test('a failing database answers 502 and logs no photo data', async () => {
    const {db, d, logs, profile} = world();
    await seed(db, profile);
    const broken = {
      ...d,
      db: {
        ...db,
        runTransaction: async () => {
          throw new Error('db: unavailable');
        },
      },
    };
    const response = await uploadAccountPhoto(await uploadPost(JPEG), broken);
    expect(response.status).toBe(502);
    expect(logs).toEqual(['account: unexpected error']);
  });
});
