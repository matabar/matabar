// Fetching the Google profile photo: only over HTTPS from a
// `*.googleusercontent.com` host, at 256 px, with no redirects, at most 1 MB
// and within 2 seconds. The bytes then go through `encodePhoto` like any other
// photo. Independent of Next.js so the tests can call it with a fake fetch.

/** The most bytes read from Google; a larger photo is refused. */
export const MAX_GOOGLE_PHOTO_BYTES = 1024 * 1024;
/** The longest a fetch may take, headers and body together. */
export const GOOGLE_PHOTO_TIMEOUT_MS = 2000;
/** The size asked of Google: the stored photo's own size. */
const GOOGLE_PHOTO_SIZE = 256;

/** `googleusercontent.com` itself is not a photo host; its subdomains are. */
const HOST = /^(?:[a-z0-9-]+\.)+googleusercontent\.com$/;

export type GooglePhotoErrorReason =
  /** The account has no Google photo address. */
  | 'none'
  /** The address is not HTTPS on a `*.googleusercontent.com` host. */
  | 'refused-url'
  /** Google answered anything but 200 (a redirect included). */
  | 'status'
  /** More than {@link MAX_GOOGLE_PHOTO_BYTES}. */
  | 'too-large'
  /** No answer within {@link GOOGLE_PHOTO_TIMEOUT_MS}. */
  | 'timeout'
  /** The request failed on the network. */
  | 'network';

/** Why the Google photo was not fetched; the message never holds the address. */
export class GooglePhotoError extends Error {
  constructor(readonly reason: GooglePhotoErrorReason) {
    super(`google photo: ${reason}`);
  }
}

/**
 * The address to fetch, sized to 256 px, or null when it is refused: only
 * `https://` on a subdomain of `googleusercontent.com`, on the default port,
 * with no user name or password. Google's size options follow the last `=` of
 * the path (`…=s96-c`); they are replaced with `s256-c`, or added.
 */
export function googlePhotoAddress(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (
    url.protocol !== 'https:' ||
    url.username !== '' ||
    url.password !== '' ||
    url.port !== '' ||
    !HOST.test(url.hostname)
  )
    return null;
  const options = url.pathname.lastIndexOf('=');
  const path = options === -1 ? url.pathname : url.pathname.slice(0, options);
  url.pathname = `${path}=s${GOOGLE_PHOTO_SIZE}-c`;
  url.search = '';
  url.hash = '';
  return url;
}

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface GooglePhotoOptions {
  fetch?: Fetch;
  timeoutMs?: number;
}

/** Reads at most `limit` bytes of `body`; more is refused and the rest cancelled. */
async function readAtMost(
  body: ReadableStream<Uint8Array>,
  limit: number,
): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let length = 0;
  const reader = body.getReader();
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > limit) {
      await reader.cancel().catch(() => undefined);
      throw new GooglePhotoError('too-large');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function download(
  url: URL,
  fetcher: Fetch,
  signal: AbortSignal,
): Promise<Uint8Array> {
  let response: Response;
  try {
    response = await fetcher(url.href, {
      redirect: 'manual',
      signal,
      headers: {accept: 'image/webp,image/png,image/jpeg'},
    });
  } catch {
    throw new GooglePhotoError(signal.aborted ? 'timeout' : 'network');
  }
  if (response.status !== 200 || !response.body) {
    await response.body?.cancel().catch(() => undefined);
    throw new GooglePhotoError('status');
  }
  const declared = Number(response.headers.get('content-length'));
  if (declared > MAX_GOOGLE_PHOTO_BYTES) {
    await response.body.cancel().catch(() => undefined);
    throw new GooglePhotoError('too-large');
  }
  try {
    return await readAtMost(response.body, MAX_GOOGLE_PHOTO_BYTES);
  } catch (error) {
    if (error instanceof GooglePhotoError) throw error;
    throw new GooglePhotoError(signal.aborted ? 'timeout' : 'network');
  }
}

/**
 * The Google photo's bytes, still to be re-encoded. Throws
 * {@link GooglePhotoError}. The deadline covers the headers and the body, and
 * holds even against a fetch that ignores the abort signal.
 */
export async function fetchGooglePhoto(
  raw: string | undefined,
  {
    fetch: fetcher = (u, i) => fetch(u, i),
    timeoutMs = GOOGLE_PHOTO_TIMEOUT_MS,
  }: GooglePhotoOptions = {},
): Promise<Uint8Array> {
  if (raw === undefined || raw === '') throw new GooglePhotoError('none');
  const url = googlePhotoAddress(raw);
  if (!url) throw new GooglePhotoError('refused-url');

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new GooglePhotoError('timeout'));
    }, timeoutMs);
  });
  try {
    return await Promise.race([
      download(url, fetcher, controller.signal),
      deadline,
    ]);
  } finally {
    clearTimeout(timer);
  }
}
