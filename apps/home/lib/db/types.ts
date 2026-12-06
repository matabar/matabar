// The stored data of an account, one interface per collection, and the two
// Firestore behaviours the code relies on: reads before writes inside a
// transaction, and `create` failing on an existing document. lib/db/firestore.ts
// and lib/db/memory.ts implement it; nothing else talks to Firestore.

/** Where the profile photo comes from. */
export type PhotoSource = 'google' | 'upload' | 'none';

/** `profiles/{uid}`: what the site shows of a person, only to them. */
export interface Profile {
  displayName: string;
  photoSource: PhotoSource;
  /** Bumped on every photo change; part of the photo's address. */
  photoVersion: number;
  /** Uploads and switches to the Google photo on one UTC day (`YYYY-MM-DD`). */
  photoChanges: {day: string; count: number};
  /** Sessions signed in before this are treated as signed out. */
  sessionsValidSince?: Date;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * `profiles/{uid}` while the account is being deleted: the profile is
 * replaced by this, which holds nothing personal. `expireAt` is set only once
 * the sign-in record is gone; the TTL policy on `profiles.expireAt` removes a
 * marker the last step failed to delete.
 */
export interface DeletionMarker {
  deleting: true;
  expireAt?: Date;
}

export type ProfileDocument = Profile | DeletionMarker;

export const isDeletionMarker = (
  document: ProfileDocument,
): document is DeletionMarker => 'deleting' in document && document.deleting;

/** `photos/{uid}`: the 256 x 256 WebP photo, kept apart so profile reads stay small. */
export interface Photo {
  bytes: Uint8Array;
  version: number;
}

/** The documents of one collection, keyed by uid. */
export interface Collection<T> {
  /** The document, or null when there is none. */
  get(id: string): Promise<T | null>;
  /** Writes a new document; throws {@link AlreadyExistsError} when one exists. */
  create(id: string, data: T): Promise<void>;
  /** Writes the document, replacing any existing one. */
  set(id: string, data: T): Promise<void>;
  /** Removes the document; nothing happens when there is none. */
  delete(id: string): Promise<void>;
}

/**
 * One collection inside a transaction. Every `get` must come before the first
 * write of the transaction, as Firestore requires; writes apply together when
 * the transaction function returns.
 */
export interface TransactionCollection<T> {
  get(id: string): Promise<T | null>;
  create(id: string, data: T): void;
  set(id: string, data: T): void;
  delete(id: string): void;
}

export interface Transaction {
  profiles: TransactionCollection<ProfileDocument>;
  photos: TransactionCollection<Photo>;
}

export interface Database {
  profiles: Collection<ProfileDocument>;
  photos: Collection<Photo>;
  /**
   * Runs `update` atomically. It may run more than once when another write
   * touches a document it read, so it must have no side effects outside the
   * transaction.
   */
  runTransaction<R>(
    update: (transaction: Transaction) => Promise<R>,
  ): Promise<R>;
}

/** `create` found an existing document. */
export class AlreadyExistsError extends Error {
  constructor(
    readonly collection: string,
    // The id is a uid: kept for callers, never put in the message (it is logged).
    readonly id: string,
  ) {
    super(`db: ${collection} document already exists`);
  }
}

/** A read after a write in one transaction, which Firestore refuses. */
export class ReadAfterWriteError extends Error {
  constructor() {
    super('db: a transaction read must come before every write');
  }
}
