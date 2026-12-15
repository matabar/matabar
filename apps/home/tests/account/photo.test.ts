import {describe, expect, test} from 'bun:test';
import sharp from 'sharp';

import {
  deleteAccount,
  headerAccount,
  removeAccountPhoto,
  saveWelcome,
  servePhoto,
  signIn,
  switchToGooglePhoto,
} from '../../lib/account';
import {memoryDatabase, type MemoryDatabase} from '../../lib/db/memory';
import type {Photo, Profile} from '../../lib/db/types';
import type {Fetch} from '../../lib/photos/google';
import {PHOTO_CHANGES_PER_DAY} from '../../lib/profiles';
import {
  deps,
  fakeToolkit,
  formPost,
  NOW,
  nowSeconds,
  origin,
  sessionCookieFor,
  withCookie,
  type FakeToolkit,
} from './fixture';

const GOOGLE_PHOTO = 'https://lh3.googleusercontent.com/a/photo=s96-c';
const SIZED = 'https://lh3.googleusercontent.com/a/photo=s256-c';

/** A 300 x 200 JPEG of one colour, as Google might serve it. */
const jpeg = (r: number) =>
  sharp({
    create: {width: 300, height: 200, channels: 3, background: {r, g: 0, b: 0}},
  })
    .jpeg()
    .toBuffer();

const RED = new Uint8Array(await jpeg(255));
const DARK = new Uint8Array(await jpeg(60));

/** A fake Google: answers `body()` and records every address asked for. */
function google(body: () => Uint8Array | Promise<Uint8Array> = () => RED) {
  const asked: string[] = [];
  const fetch: Fetch = async url => {
    asked.push(url);
    return new Response(new Uint8Array(await body()));
  };
  return {asked, fetch};
}

/**
 * One account: its database, Identity Platform, Google and logs. The photo
 * deadline is short so the deadline tests run fast; a test that needs a
 * refresh to finish inside the sign-in passes a longer one, because encoding
 * the photo with sharp can take longer than 50 ms on a busy runner.
 */
function world(fetch: Fetch = google().fetch, timeoutMs = 50) {
  const db = memoryDatabase();
  const toolkit = fakeToolkit();
  toolkit.record = {disabled: false, googlePhotoUrl: GOOGLE_PHOTO};
  const logs: string[] = [];
  const d = {
    ...deps(toolkit, logs, {db}),
    googlePhoto: {fetch, timeoutMs},
  };
  return {db, toolkit, logs, d};
}

const profileOf = (db: MemoryDatabase) =>
  db.dump().profiles['uid-1'] as Profile | undefined;
const photoOf = (db: MemoryDatabase) =>
  db.dump().photos['uid-1'] as Photo | undefined;

async function browser(ago = 60) {
  return withCookie(await sessionCookieFor(nowSeconds - ago));
}

async function welcome(d: ReturnType<typeof world>['d']) {
  return saveWelcome(
    formPost(
      '/api/account/profile',
      {displayName: 'Ada', return: '/'},
      await browser(),
    ),
    d,
  );
}

/** POST /api/session as the browser would send it after a Google sign-in. */
const sessionPost = () =>
  new Request(`${origin}/api/session`, {
    method: 'POST',
    headers: {origin, 'content-type': 'application/json'},
    body: JSON.stringify({idToken: 'id-token'}),
  });

/** Signs in again through POST /api/session, with a cookie from just now. */
async function signInAgain(
  toolkit: FakeToolkit,
  d: ReturnType<typeof world>['d'],
) {
  const cookie = await sessionCookieFor(nowSeconds - 1);
  toolkit.createSessionCookie = async () => cookie;
  return signIn(sessionPost(), d);
}

const photoPost = (
  action: 'google' | 'remove',
  cookie: Record<string, string>,
) => formPost(`/api/account/photo/${action}`, {}, cookie);

describe('the welcome step stores the Google photo', () => {
  test('from the provider entry, at 256 px, re-encoded as the stored photo', async () => {
    const {asked, fetch} = google();
    const {db, d} = world(fetch);
    expect((await welcome(d)).status).toBe(303);
    expect(asked).toEqual([SIZED]);
    const photo = photoOf(db);
    expect(photo).toBeDefined();
    const meta = await sharp(photo!.bytes).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['webp', 256, 256]);
    const profile = profileOf(db);
    expect(profile?.photoVersion).toBe(photo!.version);
    expect(profile?.photoSource).toBe('google');
    // The sign-in photo is not counted against the daily limit.
    expect(profile?.photoChanges).toBeUndefined();
  });

  test('a failed fetch still creates the profile, without a photo', async () => {
    const {db, logs, d} = world(async () => new Response(null, {status: 500}));
    expect((await welcome(d)).status).toBe(303);
    expect(profileOf(db)?.displayName).toBe('Ada');
    expect(photoOf(db)).toBeUndefined();
    expect(logs).toEqual(['photo: google photo: status']);
  });

  test("bytes the pipeline refuses are logged by lib/photos' reason", async () => {
    const {db, logs, d} = world(google(() => new Uint8Array([1, 2, 3])).fetch);
    expect((await welcome(d)).status).toBe(303);
    expect(photoOf(db)).toBeUndefined();
    expect(logs).toEqual(['photo: photo: unreadable']);
  });

  test('an address on another host is refused without a request', async () => {
    const {asked, fetch} = google();
    const {db, toolkit, logs, d} = world(fetch);
    toolkit.record = {
      disabled: false,
      googlePhotoUrl: 'https://example.org/a.jpg',
    };
    expect((await welcome(d)).status).toBe(303);
    expect(asked).toEqual([]);
    expect(photoOf(db)).toBeUndefined();
    expect(logs).toEqual(['photo: google photo: refused-url']);
  });

  test('an account without a Google photo gets initials and no log line', async () => {
    const {asked, fetch} = google();
    const {db, toolkit, logs, d} = world(fetch);
    toolkit.record = {disabled: false};
    await welcome(d);
    expect(asked).toEqual([]);
    expect(photoOf(db)).toBeUndefined();
    expect(logs).toEqual([]);
  });
});

describe('each sign-in refreshes the Google photo', () => {
  test('stores a changed photo under a new version, and leaves an unchanged one', async () => {
    let served = RED;
    const {db, toolkit, d} = world(google(() => served).fetch, 10_000);
    await welcome(d);
    const first = photoOf(db)!.version;

    expect((await signInAgain(toolkit, d)).status).toBe(204);
    expect(photoOf(db)!.version).toBe(first);

    served = DARK;
    d.now = () => new Date(NOW.getTime() + 1000);
    expect((await signInAgain(toolkit, d)).status).toBe(204);
    expect(photoOf(db)!.version).toBeGreaterThan(first);
    expect(profileOf(db)?.photoVersion).toBe(photoOf(db)!.version);
  });

  test('a slow fetch does not hold the sign-in past the deadline', async () => {
    const {db, toolkit, d} = world(() => new Promise<Response>(() => {}));
    await welcome(d);
    const started = Date.now();
    const response = await signInAgain(toolkit, d);
    expect(response.status).toBe(204);
    expect(response.headers.getSetCookie()[0]).toStartWith(
      '__Host-matabar-session=',
    );
    expect(Date.now() - started).toBeLessThan(1000);
    expect(profileOf(db)?.displayName).toBe('Ada');
  });

  test('a lookup that hangs does not hold the sign-in either', async () => {
    const {toolkit, d} = world();
    await welcome(d);
    toolkit.lookupUser = () => new Promise(() => {});
    const started = Date.now();
    expect((await signInAgain(toolkit, d)).status).toBe(204);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  test('a photo that cannot be encoded, even for want of sharp, fails neither the welcome step nor a sign-in', async () => {
    for (const failure of [
      new Error('Could not load the "sharp" module'),
      Object.assign(new Error('photo: unreadable'), {reason: 'unreadable'}),
    ]) {
      const {db, toolkit, logs, d} = world();
      d.encodePhoto = async () => {
        throw failure;
      };
      expect((await welcome(d)).status).toBe(303);
      expect(profileOf(db)?.displayName).toBe('Ada');
      expect(photoOf(db)).toBeUndefined();
      expect((await signInAgain(toolkit, d)).status).toBe(204);
      const line =
        failure.message === 'photo: unreadable'
          ? 'photo: photo: unreadable'
          : 'photo: unexpected error';
      expect(logs).toEqual([line, line]);
    }
  });

  test('a failed refresh never fails the sign-in', async () => {
    const {toolkit, logs, d} = world();
    await welcome(d);
    toolkit.lookupUser = async () => {
      throw new Error('boom');
    };
    expect((await signInAgain(toolkit, d)).status).toBe(204);
    expect(logs).toEqual(['photo: unexpected error']);
  });

  test('never replaces a removal or an upload', async () => {
    const {asked, fetch} = google();
    const {db, toolkit, d} = world(fetch);
    await welcome(d);
    const cookie = await browser();
    expect(
      (await removeAccountPhoto(photoPost('remove', cookie), d)).status,
    ).toBe(303);
    await signInAgain(toolkit, d);
    expect(profileOf(db)?.photoSource).toBe('none');
    expect(photoOf(db)).toBeUndefined();

    // An upload (#308) is stored as source `upload`; a sign-in leaves it.
    const upload = {bytes: new Uint8Array([9]), version: 5};
    await db.photos.set('uid-1', upload);
    await db.profiles.set('uid-1', {
      ...profileOf(db)!,
      photoSource: 'upload',
      photoVersion: 5,
    });
    await signInAgain(toolkit, d);
    expect(photoOf(db)).toEqual(upload);
    // Only the welcome step fetched.
    expect(asked).toEqual([SIZED]);
  });

  test('a removal made while the photo is fetched wins', async () => {
    const holder: {d?: ReturnType<typeof world>['d']} = {};
    let removeDuringFetch = false;
    const {db, toolkit, d} = world(
      google(async () => {
        if (removeDuringFetch)
          await removeAccountPhoto(
            photoPost('remove', await browser()),
            holder.d!,
          );
        return DARK;
      }).fetch,
    );
    holder.d = d;
    await welcome(d);
    removeDuringFetch = true;
    expect((await signInAgain(toolkit, d)).status).toBe(204);
    expect(profileOf(db)?.photoSource).toBe('none');
    expect(photoOf(db)).toBeUndefined();
  });

  test('stores nothing for a sign-in without a profile', async () => {
    const {asked, fetch} = google();
    const {db, toolkit, d} = world(fetch);
    expect((await signInAgain(toolkit, d)).status).toBe(204);
    expect(asked).toEqual([]);
    expect(db.dump()).toEqual({profiles: {}, photos: {}});
  });
});

describe('Use my Google photo and Remove photo', () => {
  test('switch back to Google after a removal, then remove again', async () => {
    const {db, d} = world();
    await welcome(d);
    const cookie = await browser();

    const removed = await removeAccountPhoto(photoPost('remove', cookie), d);
    expect(removed.headers.get('location')).toBe(
      `${origin}/account?saved=photo-removed#photo`,
    );
    expect(profileOf(db)?.photoSource).toBe('none');
    expect(profileOf(db)?.photoVersion).toBeUndefined();
    expect(photoOf(db)).toBeUndefined();

    const back = await switchToGooglePhoto(photoPost('google', cookie), d);
    expect(back.headers.get('location')).toBe(
      `${origin}/account?saved=photo#photo`,
    );
    expect(profileOf(db)?.photoSource).toBe('google');
    expect(profileOf(db)?.photoVersion).toBe(photoOf(db)!.version);
    expect(profileOf(db)?.photoChanges).toEqual({day: '2026-12-03', count: 1});
  });

  test(`allows ${PHOTO_CHANGES_PER_DAY} switches a day, and removal at the limit`, async () => {
    const {asked, fetch} = google();
    const {db, d} = world(fetch);
    await welcome(d);
    const cookie = await browser();
    for (let i = 0; i < PHOTO_CHANGES_PER_DAY; i++) {
      const response = await switchToGooglePhoto(
        photoPost('google', cookie),
        d,
      );
      expect(response.headers.get('location')).toEndWith('saved=photo#photo');
    }
    const fetches = asked.length;
    const refused = await switchToGooglePhoto(photoPost('google', cookie), d);
    expect(refused.headers.get('location')).toBe(
      `${origin}/account?error=photo-limit#photo`,
    );
    // Refused before the fetch.
    expect(asked.length).toBe(fetches);

    const removed = await removeAccountPhoto(photoPost('remove', cookie), d);
    expect(removed.headers.get('location')).toEndWith(
      'saved=photo-removed#photo',
    );
    expect(photoOf(db)).toBeUndefined();

    // The next UTC day starts a new count.
    d.now = () => new Date(NOW.getTime() + 24 * 3600 * 1000);
    const tomorrow = await switchToGooglePhoto(photoPost('google', cookie), d);
    expect(tomorrow.headers.get('location')).toEndWith('saved=photo#photo');
    expect(profileOf(db)?.photoChanges?.count).toBe(1);
  });

  test('a failed fetch changes nothing and is not counted', async () => {
    let fail = false;
    const {db, logs, d} = world(async () =>
      fail ? new Response(null, {status: 302}) : new Response(RED),
    );
    await welcome(d);
    const cookie = await browser();
    await removeAccountPhoto(photoPost('remove', cookie), d);
    fail = true;
    const response = await switchToGooglePhoto(photoPost('google', cookie), d);
    expect(response.headers.get('location')).toBe(
      `${origin}/account?error=photo-google#photo`,
    );
    expect(profileOf(db)?.photoSource).toBe('none');
    expect(profileOf(db)?.photoChanges).toBeUndefined();
    expect(logs).toEqual(['photo: google photo: status']);
  });

  test('a cross-site post or a signed-out browser changes nothing', async () => {
    const {db, d} = world();
    await welcome(d);
    const before = db.dump();
    const crossSite = await removeAccountPhoto(
      formPost(
        '/api/account/photo/remove',
        {},
        {
          ...(await browser()),
          origin: 'https://example.org',
        },
      ),
      d,
    );
    expect(crossSite.status).toBe(403);
    const signedOut = await switchToGooglePhoto(photoPost('google', {}), d);
    expect(signedOut.headers.get('location')).toBe(
      'https://matabar.online/login',
    );
    expect(db.dump()).toEqual(before);
  });

  test('a running deletion is finished instead, and leaves no photo', async () => {
    const {db, toolkit, d} = world();
    await welcome(d);
    await db.profiles.set('uid-1', {deleting: true});
    const response = await switchToGooglePhoto(
      photoPost('google', await browser()),
      d,
    );
    expect(response.headers.get('location')).toBe(
      'https://matabar.online/?deleted=1',
    );
    expect(photoOf(db)).toBeUndefined();
    expect(toolkit.deleted).toEqual(['uid-1']);
  });

  test('a photo fetched while the account is deleted is not stored', async () => {
    const holder: {d?: ReturnType<typeof world>['d']} = {};
    let deleteDuringFetch = false;
    const {db, toolkit, d} = world(
      google(async () => {
        if (deleteDuringFetch)
          await deleteAccount(
            formPost(
              '/api/account/delete',
              {confirm: 'delete'},
              await browser(),
            ),
            holder.d!,
          );
        return DARK;
      }).fetch,
    );
    holder.d = d;
    await welcome(d);
    await removeAccountPhoto(photoPost('remove', await browser()), d);
    deleteDuringFetch = true;
    toolkit.record = {disabled: false, googlePhotoUrl: GOOGLE_PHOTO};
    await switchToGooglePhoto(photoPost('google', await browser()), d);
    expect(photoOf(db)).toBeUndefined();
    expect(profileOf(db)).toMatchObject({deleting: true});
  });
});

describe('GET /api/account/photo', () => {
  const get = (cookie: Record<string, string>, v?: number) =>
    new Request(
      `${origin}/api/account/photo${v === undefined ? '' : `?v=${v}`}`,
      {
        headers: cookie,
      },
    );

  test("serves the owner's own photo with nosniff, no active content and private caching", async () => {
    const {db, d} = world();
    await welcome(d);
    const version = photoOf(db)!.version;
    const response = await servePhoto(get(await browser(), version), d);
    expect(response.status).toBe(200);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(
      new Uint8Array(photoOf(db)!.bytes),
    );
    expect(response.headers.get('content-type')).toBe('image/webp');
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('content-security-policy')).toBe(
      "default-src 'none'; frame-ancestors 'none'",
    );
    expect(response.headers.get('cache-control')).toBe(
      'private, max-age=31536000, immutable',
    );
    const stale = await servePhoto(get(await browser(), version - 1), d);
    expect(stale.headers.get('cache-control')).toBe('private, no-cache');
  });

  test('answers 404 when signed out, signed out everywhere, without a photo, or for another account', async () => {
    const {db, d} = world();
    await welcome(d);
    expect((await servePhoto(get({}), d)).status).toBe(404);
    const other = withCookie(await sessionCookieFor(nowSeconds - 60, 'uid-2'));
    expect((await servePhoto(get(other), d)).status).toBe(404);

    await db.profiles.set('uid-1', {
      ...profileOf(db)!,
      sessionsValidSince: new Date(NOW.getTime()),
    });
    expect((await servePhoto(get(await browser()), d)).status).toBe(404);

    await db.profiles.set('uid-1', {
      ...profileOf(db)!,
      sessionsValidSince: undefined,
    });
    await removeAccountPhoto(photoPost('remove', await browser()), d);
    const none = await servePhoto(get(await browser()), d);
    expect(none.status).toBe(404);
    expect(none.headers.get('cache-control')).toBe('no-store');
  });

  test('a failed read answers 502 and logs no uid', async () => {
    const {db, logs, d} = world();
    db.profiles.get = async () => {
      throw Object.assign(new Error('profiles/uid-1'), {code: 14});
    };
    expect((await servePhoto(get(await browser()), d)).status).toBe(502);
    expect(logs).toEqual(['photo: firestore: status 14']);
  });
});

test('the header shows the photo version, and none after a removal', async () => {
  const {db, d} = world();
  await welcome(d);
  const request = new Request(origin, {headers: await browser()});
  expect(await headerAccount(request, d)).toEqual({
    displayName: 'Ada',
    photoVersion: photoOf(db)!.version,
  });
  await removeAccountPhoto(photoPost('remove', await browser()), d);
  expect(await headerAccount(request, d)).toEqual({
    displayName: 'Ada',
    photoVersion: null,
  });
});
