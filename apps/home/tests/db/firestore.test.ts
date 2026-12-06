import {describe, expect, test} from 'bun:test';
import {Timestamp} from '@google-cloud/firestore';

import {firestoreDatabase, fromFirestore} from '../../lib/db/firestore';
import {AlreadyExistsError, ReadAfterWriteError} from '../../lib/db/types';
import {describeError} from '../../lib/errors';

describe('Firestore values', () => {
  test('turn timestamps into dates, keep bytes and plain values', () => {
    const bytes = Buffer.from([1, 2]);
    expect(
      fromFirestore({
        createdAt: Timestamp.fromDate(new Date('2026-12-06T10:00:00Z')),
        photoChanges: {day: '2026-12-06', count: 2},
        bytes,
        deleting: true,
      }),
    ).toEqual({
      createdAt: new Date('2026-12-06T10:00:00Z'),
      photoChanges: {day: '2026-12-06', count: 2},
      bytes,
      deleting: true,
    });
  });
});

/** The slice of the Firestore client the adapter uses, over a plain map. */
function fakeClient(existing: Record<string, unknown> = {}) {
  const store = new Map(Object.entries(existing));
  const calls: string[] = [];
  const alreadyExists = () =>
    Object.assign(new Error('6 ALREADY_EXISTS: projects/p/documents/x'), {
      code: 6,
    });
  const doc = (name: string) => (id: string) => {
    const path = `${name}/${id}`;
    return {
      path,
      async get() {
        calls.push(`get ${path}`);
        return {data: () => store.get(path)};
      },
      async create(data: unknown) {
        calls.push(`create ${path}`);
        if (store.has(path)) throw alreadyExists();
        store.set(path, data);
      },
      async set(data: unknown) {
        calls.push(`set ${path}`);
        store.set(path, data);
      },
      async delete() {
        calls.push(`delete ${path}`);
        store.delete(path);
      },
    };
  };
  const client = {
    collection: (name: string) => ({doc: doc(name)}),
    async runTransaction(update: (t: unknown) => Promise<unknown>) {
      const writes: Array<() => void> = [];
      const result = await update({
        get: (ref: {get: () => unknown}) => ref.get(),
        create: (ref: {path: string}, data: unknown) =>
          writes.push(() => {
            if (store.has(ref.path)) throw alreadyExists();
            store.set(ref.path, data);
          }),
        set: (ref: {path: string}, data: unknown) =>
          writes.push(() => store.set(ref.path, data)),
        delete: (ref: {path: string}) =>
          writes.push(() => store.delete(ref.path)),
      });
      for (const write of writes) write();
      return result;
    },
  };
  return {store, calls, client: client as never};
}

describe('Firestore database', () => {
  test('reads and writes profiles/{uid} and photos/{uid}', async () => {
    const {store, calls, client} = fakeClient({
      'profiles/u': {
        displayName: 'Ada',
        createdAt: Timestamp.fromMillis(0),
      },
    });
    const db = firestoreDatabase({projectId: 'p', client});
    expect(await db.profiles.get('u')).toEqual({
      displayName: 'Ada',
      createdAt: new Date(0),
    } as never);
    expect(await db.photos.get('u')).toBeNull();
    await db.photos.set('u', {bytes: new Uint8Array([1]), version: 1});
    await db.photos.delete('u');
    expect(calls).toEqual([
      'get profiles/u',
      'get photos/u',
      'set photos/u',
      'delete photos/u',
    ]);
    expect(store.has('photos/u')).toBe(false);
  });

  test('maps ALREADY_EXISTS to AlreadyExistsError, in and out of transactions', async () => {
    const {client} = fakeClient({'profiles/u': {deleting: true}});
    const db = firestoreDatabase({projectId: 'p', client});
    await expect(
      db.profiles.create('u', {deleting: true}),
    ).rejects.toBeInstanceOf(AlreadyExistsError);
    await expect(
      db.runTransaction(async t => {
        t.profiles.create('u', {deleting: true});
      }),
    ).rejects.toBeInstanceOf(AlreadyExistsError);
  });

  test('refuses a read after a write in a transaction', async () => {
    const {client} = fakeClient();
    const db = firestoreDatabase({projectId: 'p', client});
    await expect(
      db.runTransaction(async t => {
        t.photos.delete('u');
        await t.profiles.get('u');
      }),
    ).rejects.toBeInstanceOf(ReadAfterWriteError);
  });
});

describe('error descriptions for logs', () => {
  test('keep the status and drop messages that may hold a uid or token', () => {
    const firestore = Object.assign(
      new Error('5 NOT_FOUND: projects/p/documents/profiles/uid-secret'),
      {code: 5},
    );
    expect(describeError(firestore)).toBe('firestore: status 5');
    expect(describeError(new Error('token abc'))).toBe('unexpected error');
    expect(
      describeError(new AlreadyExistsError('profiles', 'uid-secret')),
    ).toBe('db: profiles document already exists');
  });
});
