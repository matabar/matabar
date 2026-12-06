// Reading an uploaded photo from a multipart form: the size limit (a declared
// length over it is refused before reading, and reading stops at it), the
// file field, and the type by the file's first bytes (JPEG, PNG and WebP;
// HEIC named on its own), and the framing the cropper sends with it
// (lib/photos/framing.ts). Loads no image library: the bytes then go through
// `encodePhoto` like any other photo. Independent of Next.js so the tests can
// call it with plain Requests.

import {parseFraming, type Framing} from './framing';

/** The largest photo file accepted: 10 MiB. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/**
 * The largest request body read: the photo plus room for the multipart
 * framing (boundaries, part headers, the file name). Reading stops here.
 */
export const MAX_UPLOAD_BODY_BYTES = MAX_UPLOAD_BYTES + 64 * 1024;

/** The form field that carries the file. */
export const UPLOAD_FIELD = 'photo';

/** The types a browser's file picker is offered (`accept`). */
export const UPLOAD_ACCEPT = 'image/jpeg,image/png,image/webp';

/**
 * The most uploads an instance reads, encodes and stores at once. Each holds
 * up to about three copies of a 10 MiB file while it waits for the
 * one-at-a-time encode, and Cloud Run sends an instance up to 80 requests at
 * once, so without this one person's parallel uploads could exhaust its
 * memory. More are refused before their body is read.
 */
export const MAX_UPLOADS_IN_FLIGHT = 2;

let uploadsInFlight = 0;

/**
 * Claims one of the {@link MAX_UPLOADS_IN_FLIGHT} places; returns the
 * function that gives it back (once), or null when all are taken.
 */
export function claimUploadSlot(): (() => void) | null {
  if (uploadsInFlight >= MAX_UPLOADS_IN_FLIGHT) return null;
  uploadsInFlight++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    uploadsInFlight--;
  };
}

export type ImageKind = 'jpeg' | 'png' | 'webp' | 'heic';

const ascii = (bytes: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...bytes.subarray(start, end));

/**
 * HEIF major brands of HEIC and HEVC still images and sequences, which phones
 * (the iPhone's default camera format) write; AVIF has its own brands and is
 * refused like any other type.
 */
const HEIC_BRANDS = new Set([
  'heic',
  'heix',
  'heim',
  'heis',
  'hevc',
  'hevx',
  'hevm',
  'hevs',
  'mif1',
  'msf1',
]);

/**
 * The image type by its first bytes, whatever the file name or the declared
 * type say, or null for anything else.
 */
export function sniffImage(bytes: Uint8Array): ImageKind | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return 'jpeg';
  if (
    bytes.length >= 8 &&
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every(
      (byte, i) => bytes[i] === byte,
    )
  )
    return 'png';
  if (
    bytes.length >= 12 &&
    ascii(bytes, 0, 4) === 'RIFF' &&
    ascii(bytes, 8, 12) === 'WEBP'
  )
    return 'webp';
  if (
    bytes.length >= 12 &&
    ascii(bytes, 4, 8) === 'ftyp' &&
    HEIC_BRANDS.has(ascii(bytes, 8, 12))
  )
    return 'heic';
  return null;
}

export type UploadErrorReason =
  /** The declared or the read body is over the limit. */
  | 'too-big'
  /** No multipart form, or no non-empty file in it. */
  | 'missing'
  /** A HEIC or HEIF photo. */
  | 'heic'
  /** Not a JPEG, PNG or WebP by its first bytes. */
  | 'type'
  /** The body did not arrive within {@link UPLOAD_READ_TIMEOUT_MS}. */
  | 'slow'
  /** Reading the body failed: the browser stopped sending. */
  | 'aborted'
  /** Framing fields that no cropper sends (`parseFraming`'s 'invalid'). */
  | 'framing';

export type UploadResult =
  | {
      ok: true;
      bytes: Uint8Array;
      kind: Exclude<ImageKind, 'heic'>;
      /** The cropper's framing, or null for the centre square (no script). */
      framing: Framing | null;
    }
  | {ok: false; reason: UploadErrorReason};

/**
 * True when the request declares a body over the limit. A missing or
 * malformed `Content-Length` (a chunked body) is left to the read.
 */
export function declaresTooMuch(request: Request): boolean {
  const declared = request.headers.get('content-length');
  if (declared === null || !/^\d+$/.test(declared)) return false;
  return Number(declared) > MAX_UPLOAD_BODY_BYTES;
}

/**
 * The longest the whole body may take to arrive: 10 MiB at about 1 Mbit/s. An
 * upload holds one of the {@link MAX_UPLOADS_IN_FLIGHT} places while it is
 * read, so a body that trickles in gives its place up here.
 */
export const UPLOAD_READ_TIMEOUT_MS = 90_000;

export type ReadResult =
  | {ok: true; bytes: Uint8Array<ArrayBuffer>}
  /** Over the limit, too slow, or the read failed (the browser went away). */
  | {ok: false; reason: 'too-big' | 'slow' | 'aborted'};

/**
 * Reads the body up to `limit` bytes within `timeoutMs` for the whole read.
 * Past either, or when a read fails, the rest is cancelled unread. Never
 * throws.
 */
export async function readAtMost(
  body: ReadableStream<Uint8Array> | null,
  limit: number,
  timeoutMs = UPLOAD_READ_TIMEOUT_MS,
): Promise<ReadResult> {
  if (body === null) return {ok: true, bytes: new Uint8Array()};
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<'slow'>(resolve => {
    timer = setTimeout(() => resolve('slow'), timeoutMs);
  });
  const stop = async (reason: 'too-big' | 'slow' | 'aborted') => {
    await reader.cancel().catch(() => undefined);
    return {ok: false, reason} as const;
  };
  try {
    for (;;) {
      let next: Awaited<ReturnType<typeof reader.read>> | 'slow';
      try {
        next = await Promise.race([reader.read(), deadline]);
      } catch {
        return await stop('aborted');
      }
      if (next === 'slow') return await stop('slow');
      if (next.done) break;
      length += next.value.byteLength;
      if (length > limit) return await stop('too-big');
      chunks.push(next.value);
    }
  } finally {
    clearTimeout(timer);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return {ok: true, bytes};
}

/**
 * Reads and drops the body up to `limit` bytes, then cancels the rest, so an
 * answer given before the upload was read still reaches the browser, which
 * may not read it while it is still sending. Never throws.
 */
export async function discardBody(
  body: ReadableStream<Uint8Array> | null,
  limit = MAX_UPLOAD_BODY_BYTES,
): Promise<void> {
  if (body === null) return;
  try {
    const reader = body.getReader();
    let length = 0;
    for (;;) {
      const {done, value} = await reader.read();
      if (done) return;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        return;
      }
    }
  } catch {
    // A body that fails to read has nothing left to drop.
  }
}

/**
 * Reads the photo of an upload form: refuses a declared length over the
 * limit before reading, stops reading at the limit or the deadline, then
 * takes the {@link UPLOAD_FIELD} file and checks its first bytes, and the
 * framing fields, all of them or none (`parseFraming`). The
 * multipart form is parsed only once the whole body is in memory and under
 * the limit. A body that is not a multipart form is cancelled unread: no
 * browser sends one from the upload form.
 */
export async function readUpload(
  request: Request,
  timeoutMs = UPLOAD_READ_TIMEOUT_MS,
): Promise<UploadResult> {
  if (declaresTooMuch(request)) {
    await request.body?.cancel().catch(() => undefined);
    return {ok: false, reason: 'too-big'};
  }
  const type = request.headers.get('content-type') ?? '';
  if (!/^multipart\/form-data\s*;/i.test(type)) {
    await request.body?.cancel().catch(() => undefined);
    return {ok: false, reason: 'missing'};
  }
  const read = await readAtMost(request.body, MAX_UPLOAD_BODY_BYTES, timeoutMs);
  if (!read.ok) return read;
  const body = read.bytes;

  let form: FormData;
  try {
    form = await new Response(body, {
      headers: {'content-type': type},
    }).formData();
  } catch {
    return {ok: false, reason: 'missing'};
  }
  const file = form.get(UPLOAD_FIELD);
  if (file === null || typeof file === 'string' || file.size === 0)
    return {ok: false, reason: 'missing'};
  if (file.size > MAX_UPLOAD_BYTES) return {ok: false, reason: 'too-big'};

  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffImage(bytes);
  if (kind === 'heic') return {ok: false, reason: 'heic'};
  if (kind === null) return {ok: false, reason: 'type'};
  const framing = parseFraming(form);
  if (framing === 'invalid') return {ok: false, reason: 'framing'};
  return {ok: true, bytes, kind, framing};
}
