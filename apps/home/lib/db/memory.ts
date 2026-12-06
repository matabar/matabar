// The in-memory twin of lib/db/firestore.ts, for `bun test` and for `next dev`
// with HOME_DEV_USER. It keeps what the code relies on: documents are copied in
// and out (as Firestore serialises them, dropping undefined fields), `create`
// fails on an existing document, a transaction reads before it writes, and a
// transaction whose reads changed before it committed runs again.
import {
  AlreadyExistsError,
  ReadAfterWriteError,
  type Collection,
  type Database,
  type Photo,
  type ProfileDocument,
  type Transaction,
  type TransactionCollection,
} from './types';

type Name = 'profiles' | 'photos';

/** Firestore retries a contended transaction five times in all. */
const MAX_ATTEMPTS = 5;

/** A deep copy without undefined fields, as a write and a read through Firestore leave it. */
function copy<T>(value: T): T {
  if (value instanceof Date) return new Date(value.getTime()) as T;
  if (value instanceof Uint8Array) return new Uint8Array(value) as T;
  if (Array.isArray(value)) return value.map(copy) as T;
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, field] of Object.entries(value))
      if (field !== undefined) out[key] = copy(field);
    return out as T;
  }
  return value;
}

export interface MemoryDatabase extends Database {
  /** Every stored document, by collection and id, for test assertions. */
  dump(): Record<Name, Record<string, unknown>>;
}

export function memoryDatabase(): MemoryDatabase {
  const documents: Record<Name, Map<string, unknown>> = {
    profiles: new Map(),
    photos: new Map(),
  };
  // Bumped on every write, deletes included, so a transaction can tell
  // whether a document it read has changed since.
  const versions = new Map<string, number>();
  const key = (name: Name, id: string) => `${name}/${id}`;
  const versionOf = (name: Name, id: string) =>
    versions.get(key(name, id)) ?? 0;

  function write(name: Name, id: string, data: unknown | undefined) {
    if (data === undefined) documents[name].delete(id);
    else documents[name].set(id, copy(data));
    versions.set(key(name, id), versionOf(name, id) + 1);
  }

  function collection<T>(name: Name): Collection<T> {
    return {
      async get(id) {
        const data = documents[name].get(id);
        return data === undefined ? null : copy(data as T);
      },
      async create(id, data) {
        if (documents[name].has(id)) throw new AlreadyExistsError(name, id);
        write(name, id, data);
      },
      async set(id, data) {
        write(name, id, data);
      },
      async delete(id) {
        write(name, id, undefined);
      },
    };
  }

  interface Write {
    name: Name;
    id: string;
    kind: 'create' | 'set' | 'delete';
    data?: unknown;
  }

  async function attempt<R>(
    update: (transaction: Transaction) => Promise<R>,
  ): Promise<{committed: true; result: R} | {committed: false}> {
    const read = new Map<string, number>();
    const writes: Write[] = [];
    const inTransaction = <T>(name: Name): TransactionCollection<T> => ({
      async get(id) {
        if (writes.length > 0) throw new ReadAfterWriteError();
        read.set(key(name, id), versionOf(name, id));
        const data = documents[name].get(id);
        return data === undefined ? null : copy(data as T);
      },
      create(id, data) {
        writes.push({name, id, kind: 'create', data: copy(data)});
      },
      set(id, data) {
        writes.push({name, id, kind: 'set', data: copy(data)});
      },
      delete(id) {
        writes.push({name, id, kind: 'delete'});
      },
    });

    const result = await update({
      profiles: inTransaction<ProfileDocument>('profiles'),
      photos: inTransaction<Photo>('photos'),
    });

    // From here to the end nothing awaits, so the commit is atomic.
    for (const [readKey, version] of read)
      if ((versions.get(readKey) ?? 0) !== version) return {committed: false};
    const exists = new Map<string, boolean>();
    for (const {name, id, kind} of writes) {
      const writeKey = key(name, id);
      const present = exists.get(writeKey) ?? documents[name].has(id);
      if (kind === 'create' && present) throw new AlreadyExistsError(name, id);
      exists.set(writeKey, kind !== 'delete');
    }
    for (const {name, id, kind, data} of writes)
      write(name, id, kind === 'delete' ? undefined : data);
    return {committed: true, result};
  }

  return {
    profiles: collection<ProfileDocument>('profiles'),
    photos: collection<Photo>('photos'),
    async runTransaction(update) {
      for (let attempts = 1; attempts <= MAX_ATTEMPTS; attempts++) {
        const outcome = await attempt(update);
        if (outcome.committed) return outcome.result;
      }
      throw new Error('db: transaction contended too often');
    },
    dump() {
      const out = {} as Record<Name, Record<string, unknown>>;
      for (const name of ['profiles', 'photos'] as const)
        out[name] = Object.fromEntries(
          [...documents[name]].map(([id, data]) => [id, copy(data)]),
        );
      return out;
    },
  };
}
