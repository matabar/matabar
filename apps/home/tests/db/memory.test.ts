import {describe, expect, test} from 'bun:test';

import {memoryDatabase} from '../../lib/db/memory';
import {
  AlreadyExistsError,
  isDeletionMarker,
  ReadAfterWriteError,
  type Profile,
} from '../../lib/db/types';

const profile = (displayName = 'Ada'): Profile => ({
  displayName,
  photoSource: 'google',
  photoVersion: 1,
  photoChanges: {day: '2026-12-06', count: 0},
  createdAt: new Date('2026-12-06T10:00:00Z'),
  updatedAt: new Date('2026-12-06T10:00:00Z'),
});

describe('in-memory database', () => {
  test('stores copies: changing a value read or written changes nothing stored', async () => {
    const db = memoryDatabase();
    const written = profile();
    await db.profiles.set('u', written);
    written.displayName = 'changed';
    const read = (await db.profiles.get('u')) as Profile;
    expect(read.displayName).toBe('Ada');
    read.createdAt.setFullYear(2000);
    expect(((await db.profiles.get('u')) as Profile).createdAt).toEqual(
      new Date('2026-12-06T10:00:00Z'),
    );

    const bytes = new Uint8Array([1, 2, 3]);
    await db.photos.set('u', {bytes, version: 1});
    bytes[0] = 9;
    expect((await db.photos.get('u'))?.bytes).toEqual(
      new Uint8Array([1, 2, 3]),
    );
  });

  test('drops undefined fields, as Firestore with ignoreUndefinedProperties does', async () => {
    const db = memoryDatabase();
    await db.profiles.set('u', {...profile(), sessionsValidSince: undefined});
    expect(Object.keys((await db.profiles.get('u')) ?? {})).not.toContain(
      'sessionsValidSince',
    );
  });

  test('create fails on an existing document; set replaces; delete is idempotent', async () => {
    const db = memoryDatabase();
    expect(await db.profiles.get('u')).toBeNull();
    await db.profiles.create('u', profile());
    await expect(
      db.profiles.create('u', profile('Bea')),
    ).rejects.toBeInstanceOf(AlreadyExistsError);
    expect(((await db.profiles.get('u')) as Profile).displayName).toBe('Ada');
    await db.profiles.set('u', {deleting: true});
    const marker = await db.profiles.get('u');
    expect(marker && isDeletionMarker(marker)).toBe(true);
    await db.profiles.delete('u');
    await db.profiles.delete('u');
    expect(await db.profiles.get('u')).toBeNull();
  });

  test('an AlreadyExistsError never names the uid in its message', () => {
    expect(
      new AlreadyExistsError('profiles', 'uid-secret').message,
    ).not.toContain('uid-secret');
  });
});

describe('in-memory transactions', () => {
  test('apply every write together, or none when a create finds a document', async () => {
    const db = memoryDatabase();
    await db.profiles.set('u', profile());
    await db.photos.set('u', {bytes: new Uint8Array([1]), version: 1});

    await db.runTransaction(async t => {
      await t.profiles.get('u');
      t.profiles.set('u', {deleting: true});
      t.photos.delete('u');
    });
    expect(db.dump()).toEqual({profiles: {u: {deleting: true}}, photos: {}});

    await expect(
      db.runTransaction(async t => {
        t.photos.set('u', {bytes: new Uint8Array([2]), version: 2});
        t.profiles.create('u', profile());
      }),
    ).rejects.toBeInstanceOf(AlreadyExistsError);
    expect(db.dump()).toEqual({profiles: {u: {deleting: true}}, photos: {}});
  });

  test('refuse a read after a write, as Firestore does', async () => {
    const db = memoryDatabase();
    await expect(
      db.runTransaction(async t => {
        t.profiles.set('u', profile());
        await t.profiles.get('u');
      }),
    ).rejects.toBeInstanceOf(ReadAfterWriteError);
    expect(await db.profiles.get('u')).toBeNull();
  });

  test('run again when a document read changed before the commit', async () => {
    const db = memoryDatabase();
    await db.profiles.set('u', profile('Ada'));
    let runs = 0;
    const result = await db.runTransaction(async t => {
      runs += 1;
      const current = (await t.profiles.get('u')) as Profile;
      // Another request writes between this read and the commit, once.
      if (runs === 1) await db.profiles.set('u', profile('Bea'));
      t.profiles.set('u', {...current, photoVersion: current.photoVersion + 1});
      return current.displayName;
    });
    expect(runs).toBe(2);
    expect(result).toBe('Bea');
    expect(((await db.profiles.get('u')) as Profile).displayName).toBe('Bea');
  });

  test('give up after five contended runs, writing nothing', async () => {
    const db = memoryDatabase();
    let runs = 0;
    await expect(
      db.runTransaction(async t => {
        runs += 1;
        await t.profiles.get('u');
        await db.photos.delete('other');
        await db.profiles.delete('u');
        t.profiles.set('u', profile());
      }),
    ).rejects.toThrow('contended');
    expect(runs).toBe(5);
    expect(await db.profiles.get('u')).toBeNull();
  });
});
