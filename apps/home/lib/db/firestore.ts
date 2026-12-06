// The Firestore implementation of lib/db, for the deployed site. It reaches
// the `(default)` database as the Cloud Run service account (home-run) through
// the metadata server, in REST mode (`preferRest`), so no gRPC runs under Bun.
// The client library loads on the first call, so pages that never reach the
// database do not pay for it at start-up.
import type {
  DocumentReference,
  Firestore,
  Transaction as FirestoreTransaction,
} from '@google-cloud/firestore';

import {
  AlreadyExistsError,
  ReadAfterWriteError,
  type Collection,
  type Database,
  type Photo,
  type ProfileDocument,
  type TransactionCollection,
} from './types';

type Name = 'profiles' | 'photos';

/** gRPC status ALREADY_EXISTS, which Firestore also uses over REST. */
const ALREADY_EXISTS = 6;

const isAlreadyExists = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  (error as {code?: unknown}).code === ALREADY_EXISTS;

/** A Firestore `Timestamp`, recognised without loading the library. */
const isTimestamp = (value: object): value is {toDate(): Date} =>
  typeof (value as {toDate?: unknown}).toDate === 'function' &&
  typeof (value as {seconds?: unknown}).seconds === 'number' &&
  typeof (value as {nanoseconds?: unknown}).nanoseconds === 'number';

/**
 * A stored value as lib/db types it: Firestore returns timestamps as
 * `Timestamp` and bytes as `Buffer` (a `Uint8Array`).
 */
export function fromFirestore(value: unknown): unknown {
  if (value === null || typeof value !== 'object') return value;
  if (isTimestamp(value)) return value.toDate();
  if (value instanceof Uint8Array) return value;
  if (Array.isArray(value)) return value.map(fromFirestore);
  return Object.fromEntries(
    Object.entries(value).map(([key, field]) => [key, fromFirestore(field)]),
  );
}

export interface FirestoreOptions {
  projectId: string;
  /** Tests pass a client; the site builds one on first use. */
  client?: Pick<Firestore, 'collection' | 'runTransaction'>;
}

export function firestoreDatabase({
  projectId,
  client,
}: FirestoreOptions): Database {
  let firestore: Promise<NonNullable<FirestoreOptions['client']>> | undefined =
    client && Promise.resolve(client);
  const db = () =>
    (firestore ??= import('@google-cloud/firestore').then(
      ({Firestore}) =>
        new Firestore({
          projectId,
          databaseId: '(default)',
          preferRest: true,
          ignoreUndefinedProperties: true,
        }),
    ));
  const ref = async (name: Name, id: string) =>
    (await db()).collection(name).doc(id);
  const read = <T>(data: unknown) =>
    data === undefined ? null : (fromFirestore(data) as T);

  function collection<T>(name: Name): Collection<T> {
    return {
      async get(id) {
        return read<T>((await (await ref(name, id)).get()).data());
      },
      async create(id, data) {
        try {
          await (await ref(name, id)).create(data as object);
        } catch (error) {
          if (isAlreadyExists(error)) throw new AlreadyExistsError(name, id);
          throw error;
        }
      },
      async set(id, data) {
        await (await ref(name, id)).set(data as object);
      },
      async delete(id) {
        await (await ref(name, id)).delete();
      },
    };
  }

  return {
    profiles: collection<ProfileDocument>('profiles'),
    photos: collection<Photo>('photos'),
    async runTransaction(update) {
      let created: {name: Name; id: string} | undefined;
      try {
        const store = await db();
        return await store.runTransaction(async (t: FirestoreTransaction) => {
          created = undefined;
          let wrote = false;
          const inTransaction = <T>(name: Name): TransactionCollection<T> => {
            const doc = (id: string): DocumentReference =>
              store.collection(name).doc(id);
            return {
              async get(id) {
                if (wrote) throw new ReadAfterWriteError();
                return read<T>((await t.get(doc(id))).data());
              },
              create(id, data) {
                wrote = true;
                created ??= {name, id};
                t.create(doc(id), data as object);
              },
              set(id, data) {
                wrote = true;
                t.set(doc(id), data as object);
              },
              delete(id) {
                wrote = true;
                t.delete(doc(id));
              },
            };
          };
          return update({
            profiles: inTransaction<ProfileDocument>('profiles'),
            photos: inTransaction<Photo>('photos'),
          });
        });
      } catch (error) {
        if (isAlreadyExists(error) && created)
          throw new AlreadyExistsError(created.name, created.id);
        throw error;
      }
    },
  };
}
