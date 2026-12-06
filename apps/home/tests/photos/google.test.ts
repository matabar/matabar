import {describe, expect, test} from 'bun:test';

import {
  fetchGooglePhoto,
  googlePhotoAddress,
  GooglePhotoError,
  MAX_GOOGLE_PHOTO_BYTES,
  type Fetch,
} from '../../lib/photos/google';

const PHOTO = 'https://lh3.googleusercontent.com/a/ACg8ocK-abc=s96-c';

/** The reason of the GooglePhotoError that `work` rejects with. */
async function reasonOf(work: Promise<unknown>) {
  try {
    await work;
  } catch (error) {
    if (error instanceof GooglePhotoError) return error.reason;
    throw error;
  }
  throw new Error('expected a GooglePhotoError');
}

describe('the Google photo address', () => {
  test('asks for 256 px, replacing or adding the size options', () => {
    expect(googlePhotoAddress(PHOTO)?.href).toBe(
      'https://lh3.googleusercontent.com/a/ACg8ocK-abc=s256-c',
    );
    expect(
      googlePhotoAddress('https://lh5.googleusercontent.com/a/xyz')?.href,
    ).toBe('https://lh5.googleusercontent.com/a/xyz=s256-c');
    expect(
      googlePhotoAddress(
        'https://LH3.GoogleUserContent.com/a/xyz=s96-c?sz=50#x',
      )?.href,
    ).toBe('https://lh3.googleusercontent.com/a/xyz=s256-c');
  });

  test('refuses every address that is not HTTPS on a googleusercontent.com subdomain', () => {
    for (const raw of [
      'http://lh3.googleusercontent.com/a/x=s96-c',
      'https://googleusercontent.com/a/x',
      'https://lh3.googleusercontent.com.example.org/a/x',
      'https://evilgoogleusercontent.com/a/x',
      'https://example.org/lh3.googleusercontent.com/a/x',
      'https://lh3.googleusercontent.com:8443/a/x',
      'https://user:pass@lh3.googleusercontent.com/a/x',
      'https://lh3.googleusercontent.com%2e.example.org/a/x',
      'data:image/png;base64,AAAA',
      'file:///etc/passwd',
      'not a url',
    ])
      expect(googlePhotoAddress(raw)).toBeNull();
  });
});

describe('fetching the Google photo', () => {
  test('fetches the 256 px address without following redirects', async () => {
    const calls: Array<{url: string; init?: RequestInit}> = [];
    const fetch: Fetch = async (url, init) => {
      calls.push({url, init});
      return new Response(new Uint8Array([1, 2, 3]));
    };
    expect(await fetchGooglePhoto(PHOTO, {fetch})).toEqual(
      new Uint8Array([1, 2, 3]),
    );
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(
      'https://lh3.googleusercontent.com/a/ACg8ocK-abc=s256-c',
    );
    expect(calls[0]?.init?.redirect).toBe('manual');
  });

  test('refuses another host without fetching, and an account with no photo', async () => {
    let fetched = false;
    const fetch: Fetch = async () => {
      fetched = true;
      return new Response('x');
    };
    expect(
      await reasonOf(fetchGooglePhoto('https://example.org/a.jpg', {fetch})),
    ).toBe('refused-url');
    expect(await reasonOf(fetchGooglePhoto(undefined, {fetch}))).toBe('none');
    expect(fetched).toBe(false);
  });

  test('refuses a redirect and any other status', async () => {
    for (const status of [301, 302, 404, 500]) {
      const fetch: Fetch = async () =>
        new Response(null, {
          status,
          headers: {location: 'https://example.org/a.jpg'},
        });
      expect(await reasonOf(fetchGooglePhoto(PHOTO, {fetch}))).toBe('status');
    }
  });

  test('refuses more than 1 MB, declared or streamed', async () => {
    const declared: Fetch = async () =>
      new Response('x', {
        headers: {'content-length': String(MAX_GOOGLE_PHOTO_BYTES + 1)},
      });
    expect(await reasonOf(fetchGooglePhoto(PHOTO, {fetch: declared}))).toBe(
      'too-large',
    );

    let pulled = 0;
    const endless: Fetch = async () =>
      new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            pulled++;
            controller.enqueue(new Uint8Array(64 * 1024));
          },
        }),
      );
    expect(await reasonOf(fetchGooglePhoto(PHOTO, {fetch: endless}))).toBe(
      'too-large',
    );
    // It stopped just past the limit instead of reading on.
    expect(pulled).toBeLessThan(20);

    const exact: Fetch = async () =>
      new Response(new Uint8Array(MAX_GOOGLE_PHOTO_BYTES));
    expect((await fetchGooglePhoto(PHOTO, {fetch: exact})).byteLength).toBe(
      MAX_GOOGLE_PHOTO_BYTES,
    );
  });

  test('gives up at the deadline, even when the fetch ignores the abort', async () => {
    let aborted = false;
    const hangs: Fetch = (_, init) =>
      new Promise(() => {
        init?.signal?.addEventListener('abort', () => {
          aborted = true;
        });
      });
    const started = Date.now();
    expect(
      await reasonOf(fetchGooglePhoto(PHOTO, {fetch: hangs, timeoutMs: 30})),
    ).toBe('timeout');
    expect(Date.now() - started).toBeLessThan(1000);
    expect(aborted).toBe(true);

    const slowBody: Fetch = async () =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new Uint8Array(10));
          },
        }),
      );
    expect(
      await reasonOf(fetchGooglePhoto(PHOTO, {fetch: slowBody, timeoutMs: 30})),
    ).toBe('timeout');
  });

  test('reports a network failure by reason only', async () => {
    const fails: Fetch = async () => {
      throw new TypeError(`fetch failed: ${PHOTO}`);
    };
    try {
      await fetchGooglePhoto(PHOTO, {fetch: fails});
      throw new Error('expected a failure');
    } catch (error) {
      expect(error).toBeInstanceOf(GooglePhotoError);
      expect((error as Error).message).toBe('google photo: network');
    }
  });
});
