import {describe, expect, test} from 'bun:test';

import {
  accountView,
  MARKER_LIFETIME_MS,
  deleteAccount,
  headerAccount,
  renameAccount,
  saveWelcome,
  signedInDestination,
  signOut,
} from '../../lib/account';
import {memoryDatabase, type MemoryDatabase} from '../../lib/db/memory';
import type {Profile, ProfileDocument} from '../../lib/db/types';
import {IdentityToolkitError} from '../../lib/identity-toolkit';
import {createProfile} from '../../lib/profiles';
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

const DAY = 24 * 3600 * 1000;
const later = (ms: number) => () => new Date(NOW.getTime() + ms);

/** A signed-in browser of `uid`, signed in `ago` seconds before NOW. */
async function browser(uid = 'uid-1', ago = 60) {
  return withCookie(await sessionCookieFor(nowSeconds - ago, uid));
}

/** The marker a finished deletion leaves for the TTL policy, set at `at`. */
const finished = (at = NOW) => ({
  profiles: {
    'uid-1': {
      deleting: true as const,
      expireAt: new Date(at.getTime() + MARKER_LIFETIME_MS),
    },
  },
  photos: {},
});

const profileOf = (db: MemoryDatabase, uid = 'uid-1') =>
  db.dump().profiles[uid] as ProfileDocument | undefined;

/** A world with one account that has passed the welcome step as "Ada". */
async function withProfile() {
  const db = memoryDatabase();
  const toolkit = fakeToolkit();
  const cookie = await browser();
  const response = await saveWelcome(
    formPost('/api/account/profile', {displayName: 'Ada', return: '/'}, cookie),
    deps(toolkit, [], {db}),
  );
  expect(response.status).toBe(303);
  return {db, toolkit, cookie};
}

const welcome = (
  fields: Record<string, string>,
  cookie: Record<string, string>,
  d: ReturnType<typeof deps>,
) => saveWelcome(formPost('/api/account/profile', fields, cookie), d);

describe('the welcome step (POST /api/account/profile)', () => {
  test('creates the profile with the cleaned name and goes on to the checked address', async () => {
    const db = memoryDatabase();
    const response = await welcome(
      {displayName: ' Ada‮ ', return: '/docs'},
      await browser(),
      deps(fakeToolkit(), [], {db}),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe(
      'https://matabar.online/docs',
    );
    expect(profileOf(db)).toEqual({
      displayName: 'Ada',
      createdAt: NOW,
      updatedAt: NOW,
    });
  });

  test('a double submit is harmless: the first name stays and both go on', async () => {
    const {db, cookie} = await withProfile();
    const again = await welcome(
      {displayName: 'Bea', return: 'https://evil.example/'},
      cookie,
      deps(fakeToolkit(), [], {db, now: later(1000)}),
    );
    expect(again.status).toBe(303);
    expect(again.headers.get('location')).toBe('https://matabar.online/');
    expect(profileOf(db)).toEqual({
      displayName: 'Ada',
      createdAt: NOW,
      updatedAt: NOW,
    });
  });

  test('a refused name goes back to the step with the reason and stores nothing', async () => {
    const db = memoryDatabase();
    for (const [displayName, error] of [
      ['  ‏ ', 'empty'],
      ['a'.repeat(41), 'too-long'],
    ]) {
      const response = await welcome(
        {displayName: displayName!, return: '/docs'},
        await browser(),
        deps(fakeToolkit(), [], {db}),
      );
      expect(response.status).toBe(303);
      const location = new URL(response.headers.get('location')!);
      expect(location.origin).toBe(origin);
      expect(location.pathname).toBe('/account/welcome');
      expect(location.searchParams.get('error')).toBe(error!);
      expect(location.searchParams.get('return')).toBe(
        'https://matabar.online/docs',
      );
      // The name itself never travels in the address.
      expect(location.toString()).not.toContain('aaaa');
    }
    expect(db.dump().profiles).toEqual({});
  });

  test('refuses a cross-site post and a signed-out one', async () => {
    const db = memoryDatabase();
    const crossSite = await welcome(
      {displayName: 'Ada'},
      {...(await browser()), origin: 'https://evil.example'},
      deps(fakeToolkit(), [], {db}),
    );
    expect(crossSite.status).toBe(403);
    const anonymous = await welcome(
      {displayName: 'Ada'},
      {},
      deps(fakeToolkit(), [], {db}),
    );
    expect(anonymous.headers.get('location')).toBe(
      'https://matabar.online/login',
    );
    expect(db.dump().profiles).toEqual({});
  });

  test('a failed write answers 502 and logs no name', async () => {
    const db = memoryDatabase();
    db.profiles.create = async () => {
      throw Object.assign(new Error('Ada at profiles/uid-1'), {code: 14});
    };
    const logs: string[] = [];
    const response = await welcome(
      {displayName: 'Ada'},
      await browser(),
      deps(fakeToolkit(), logs, {db}),
    );
    expect(response.status).toBe(502);
    expect(logs).toEqual(['account: firestore: status 14']);
  });
});

describe('changing the name (POST /api/account/name)', () => {
  const rename = (
    displayName: string,
    cookie: Record<string, string>,
    d: ReturnType<typeof deps>,
  ) => renameAccount(formPost('/api/account/name', {displayName}, cookie), d);

  test('saves the cleaned name and says so', async () => {
    const {db, toolkit, cookie} = await withProfile();
    const response = await rename(
      '  שָׁלוֹם  ',
      cookie,
      deps(toolkit, [], {db, now: later(5000)}),
    );
    expect(response.headers.get('location')).toBe(
      'https://matabar.online/account?saved=name',
    );
    expect(profileOf(db)).toEqual({
      displayName: 'שָׁלוֹם'.normalize('NFC'),
      createdAt: NOW,
      updatedAt: new Date(NOW.getTime() + 5000),
    });
  });

  test('a refused name goes back to the field with the reason', async () => {
    const {db, toolkit, cookie} = await withProfile();
    const response = await rename('', cookie, deps(toolkit, [], {db}));
    expect(response.headers.get('location')).toBe(
      'https://matabar.online/account?error=empty#display-name',
    );
    expect((profileOf(db) as Profile).displayName).toBe('Ada');
  });

  test('without a profile, it goes to the welcome step and creates nothing', async () => {
    const db = memoryDatabase();
    const response = await rename(
      'Ada',
      await browser(),
      deps(fakeToolkit(), [], {db}),
    );
    expect(response.headers.get('location')).toBe(
      'https://matabar.online/account/welcome?return=https%3A%2F%2Fmatabar.online%2Faccount',
    );
    expect(db.dump().profiles).toEqual({});
  });
});

describe('the header', () => {
  test('shows the display name, or "Account" before the welcome step', async () => {
    const {db, toolkit, cookie} = await withProfile();
    const request = new Request(origin, {headers: cookie});
    expect(await headerAccount(request, deps(toolkit, [], {db}))).toEqual({
      displayName: 'Ada',
      photoVersion: null,
    });
    const fresh = new Request(origin, {headers: await browser('uid-2')});
    expect(await headerAccount(fresh, deps(toolkit, [], {db}))).toEqual({
      displayName: null,
      photoVersion: null,
    });
    expect(
      await headerAccount(new Request(origin), deps(toolkit, [], {db})),
    ).toBeNull();
  });

  test('treats the cookie of a deleted account, which has no profile, as signed out', async () => {
    const toolkit = fakeToolkit();
    toolkit.record = null;
    const request = new Request(origin, {headers: await browser()});
    expect(await headerAccount(request, deps(toolkit))).toBeNull();
  });

  test('shows "Account" when the profile cannot be read, and logs no uid', async () => {
    const db = memoryDatabase();
    db.profiles.get = async () => {
      throw Object.assign(new Error('profiles/uid-1'), {code: 14});
    };
    const logs: string[] = [];
    const request = new Request(origin, {headers: await browser()});
    expect(
      await headerAccount(request, deps(fakeToolkit(), logs, {db})),
    ).toEqual({displayName: null, photoVersion: null});
    expect(logs).toEqual(['header: firestore: status 14']);
  });
});

describe('sign out everywhere (POST /api/logout)', () => {
  test('signs the header and the account pages out in other browsers', async () => {
    const {db, toolkit, cookie: here} = await withProfile();
    const elsewhere = await browser('uid-1', 30);
    // Revocation fails, so only the profile's sessionsValidSince ends the
    // other session; Identity Platform would refuse its POSTs otherwise too.
    toolkit.revokeSessions = async () => {
      throw new IdentityToolkitError('revokeSessions', 503);
    };
    const logs: string[] = [];
    const response = await signOut(
      formPost('/api/logout', {return: '/'}, here),
      deps(toolkit, logs, {db}),
    );
    expect(response.status).toBe(303);
    expect(response.headers.get('clear-site-data')).toBe('"cache"');
    expect(logs).toEqual(['logout: identity toolkit revokeSessions: HTTP 503']);
    expect((profileOf(db) as Profile).sessionsValidSince).toEqual(NOW);

    const d = deps(toolkit, [], {db, now: later(1000)});
    const other = new Request(origin, {headers: elsewhere});
    expect(await headerAccount(other, d)).toBeNull();
    expect(await accountView(other, d)).toEqual({kind: 'signed-out'});
    const post = await renameAccount(
      formPost('/api/account/name', {displayName: 'Eve'}, elsewhere),
      d,
    );
    expect(post.headers.get('location')).toBe('https://matabar.online/login');
    expect((profileOf(db) as Profile).displayName).toBe('Ada');

    // A new sign-in after the sign-out shows the name again.
    const next = new Request(origin, {
      headers: withCookie(await sessionCookieFor(nowSeconds + 1)),
    });
    expect(await headerAccount(next, d)).toEqual({
      displayName: 'Ada',
      photoVersion: null,
    });
  });

  test('a session without a profile signs out without creating one', async () => {
    const db = memoryDatabase();
    const response = await signOut(
      formPost('/api/logout', {}, await browser()),
      deps(fakeToolkit(), [], {db}),
    );
    expect(response.status).toBe(303);
    expect(db.dump().profiles).toEqual({});
  });
});

describe('account deletion', () => {
  const remove = (cookie: Record<string, string>, d: ReturnType<typeof deps>) =>
    deleteAccount(
      formPost('/api/account/delete', {confirm: 'delete'}, cookie),
      d,
    );

  test('erases the name and photo before the sign-in record, then leaves an expiring marker', async () => {
    const {db, toolkit, cookie} = await withProfile();
    await db.photos.set('uid-1', {bytes: new Uint8Array([1, 2]), version: 1});
    let seenByDelete: unknown;
    const deleteUser = toolkit.deleteUser;
    toolkit.deleteUser = async uid => {
      seenByDelete = db.dump();
      await deleteUser(uid);
    };
    const response = await remove(cookie, deps(toolkit, [], {db}));
    expect(response.headers.get('location')).toBe(
      'https://matabar.online/?deleted=1',
    );
    expect(response.headers.get('clear-site-data')).toBe('"cache"');
    expect(seenByDelete).toEqual({
      profiles: {'uid-1': {deleting: true}},
      photos: {},
    });
    expect(toolkit.deleted).toEqual(['uid-1']);
    expect(db.dump()).toEqual(finished());
  });

  test('a resumed deletion deletes a photo left beside an existing marker', async () => {
    const {db, toolkit, cookie} = await withProfile();
    toolkit.deleteUser = async () => {
      throw new IdentityToolkitError('deleteUser', 503);
    };
    await db.photos.set('uid-1', {bytes: new Uint8Array([1]), version: 1});
    expect((await remove(cookie, deps(toolkit, [], {db}))).status).toBe(502);
    expect(db.dump()).toEqual({
      profiles: {'uid-1': {deleting: true}},
      photos: {},
    });
    // Step 1 runs again on the next request and keeps the marker as it is,
    // but deletes whatever photo it finds.
    await db.photos.set('uid-1', {bytes: new Uint8Array([2]), version: 2});
    await remove(cookie, deps(toolkit, [], {db}));
    expect(db.dump().photos).toEqual({});
  });

  test('a welcome step in flight cannot recreate the profile after the deletion', async () => {
    const {db, toolkit, cookie} = await withProfile();
    await remove(cookie, deps(toolkit, [], {db}));
    // A Continue that passed its checks before the deletion writes late.
    expect(await createProfile(db, 'uid-1', 'Ada', NOW)).toEqual({
      created: false,
      existing: finished().profiles['uid-1'],
    });
    expect(db.dump()).toEqual(finished());
  });

  test('step 3 failing, two days passing, and the next request finishing it without a profile', async () => {
    const {db, toolkit, cookie} = await withProfile();
    const deleteUser = toolkit.deleteUser;
    toolkit.deleteUser = async () => {
      throw new IdentityToolkitError('deleteUser', 503);
    };
    expect((await remove(cookie, deps(toolkit, [], {db}))).status).toBe(502);
    // The name is gone, and the marker cannot expire while the user remains.
    expect(profileOf(db)).toEqual({deleting: true});

    toolkit.deleteUser = deleteUser;
    const twoDaysLater = deps(toolkit, [], {db, now: later(2 * DAY)});
    expect(profileOf(db)).toEqual({deleting: true});
    // The next request is the welcome step's Continue: it finishes the
    // deletion instead of creating a profile.
    const response = await welcome(
      {displayName: 'Ada', return: '/'},
      cookie,
      twoDaysLater,
    );
    expect(response.headers.get('location')).toBe(
      'https://matabar.online/?deleted=1',
    );
    expect(response.headers.getSetCookie().join()).toContain('Max-Age=0');
    expect(toolkit.deleted).toEqual(['uid-1']);
    expect(db.dump()).toEqual(finished(new Date(NOW.getTime() + 2 * DAY)));
  });

  test('a page view finishes a stopped deletion too, and shows the visitor signed out', async () => {
    for (const view of ['header', 'account page'] as const) {
      const {db, toolkit, cookie} = await withProfile();
      const deleteUser = toolkit.deleteUser;
      toolkit.deleteUser = async () => {
        throw new IdentityToolkitError('deleteUser', 503);
      };
      await remove(cookie, deps(toolkit, [], {db}));
      toolkit.deleteUser = deleteUser;
      const d = deps(toolkit, [], {db, now: later(2 * DAY)});
      const request = new Request(origin, {headers: cookie});
      if (view === 'header') expect(await headerAccount(request, d)).toBeNull();
      else expect(await accountView(request, d)).toEqual({kind: 'deleted'});
      expect(toolkit.deleted).toEqual(['uid-1']);
      expect(db.dump()).toEqual(finished(new Date(NOW.getTime() + 2 * DAY)));
    }
  });

  test('the account page offers to finish a deletion that still cannot finish', async () => {
    const {db, toolkit, cookie} = await withProfile();
    toolkit.deleteUser = async () => {
      throw new IdentityToolkitError('deleteUser', 503);
    };
    await remove(cookie, deps(toolkit, [], {db}));
    const request = new Request(origin, {headers: cookie});
    expect(await accountView(request, deps(toolkit, [], {db}))).toEqual({
      kind: 'deleting',
    });
  });

  test("a deleted account's cookie is refused on every POST and writes nothing", async () => {
    for (const markerGone of [false, true]) {
      const {db, toolkit, cookie} = await withProfile();
      await remove(cookie, deps(toolkit, [], {db}));
      expect(toolkit.record).toBeNull();
      // While the marker lasts, a request only finishes the deletion again;
      // once the TTL policy has removed it, the session check refuses it.
      if (markerGone) await db.profiles.delete('uid-1');
      const before = db.dump();
      const d = deps(toolkit, [], {db, now: later(1000)});
      for (const response of [
        await welcome({displayName: 'Ada'}, cookie, d),
        await renameAccount(
          formPost('/api/account/name', {displayName: 'Ada'}, cookie),
          d,
        ),
        await remove(cookie, d),
      ]) {
        expect(response.status).toBe(303);
        expect(response.headers.get('location')).toBe(
          markerGone
            ? 'https://matabar.online/login'
            : 'https://matabar.online/?deleted=1',
        );
        expect(response.headers.getSetCookie().join()).toContain('Max-Age=0');
      }
      const logout = await signOut(formPost('/api/logout', {}, cookie), d);
      expect(logout.status).toBe(303);
      expect(db.dump()).toEqual(before);
      expect(toolkit.deleted).toEqual(['uid-1']);
    }
  });
});

describe('the account pages', () => {
  test('see who is signed in, and whether they have passed the welcome step', async () => {
    const {db, toolkit, cookie} = await withProfile();
    const d = deps(toolkit, [], {db});
    const view = await accountView(new Request(origin, {headers: cookie}), d);
    expect(view.kind).toBe('profile');
    const fresh = await accountView(
      new Request(origin, {headers: await browser('uid-2')}),
      d,
    );
    expect(fresh.kind).toBe('new');
    expect(await accountView(new Request(origin), d)).toEqual({
      kind: 'signed-out',
    });
    const revoked: FakeToolkit = fakeToolkit();
    revoked.record = {disabled: false, validSince: nowSeconds};
    expect(
      await accountView(
        new Request(origin, {headers: cookie}),
        deps(revoked, [], {db}),
      ),
    ).toEqual({kind: 'signed-out'});
  });
});

describe('the login page', () => {
  test('shows the sign-in to a cookie that Identity Platform revoked, even with a profile the header accepts', async () => {
    const {db, cookie} = await withProfile();
    const revoked = fakeToolkit();
    revoked.record = {disabled: false, validSince: nowSeconds};
    const d = deps(revoked, [], {db});
    const request = new Request(origin, {headers: cookie});
    // The header still shows the name: it checks only the profile.
    expect(await headerAccount(request, d)).toEqual({
      displayName: 'Ada',
      photoVersion: null,
    });
    // /account sends this cookie to /login, so /login must not send it back.
    const view = await accountView(request, d);
    expect(view).toEqual({kind: 'signed-out'});
    expect(signedInDestination(view, `${origin}/account`)).toBeNull();
  });

  test('sends a signed-in visitor on, and one without a profile to the welcome step', async () => {
    const {db, toolkit, cookie} = await withProfile();
    const d = deps(toolkit, [], {db});
    const back = `${origin}/docs`;
    expect(
      signedInDestination(
        await accountView(new Request(origin, {headers: cookie}), d),
        back,
      ),
    ).toBe(back);
    expect(
      signedInDestination(
        await accountView(
          new Request(origin, {headers: await browser('uid-2')}),
          d,
        ),
        back,
      ),
    ).toBe('/account/welcome?return=https%3A%2F%2Fmatabar.online%2Fdocs');
    expect(signedInDestination({kind: 'deleted'}, back)).toBeNull();
  });
});
