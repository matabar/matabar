import {describe, expect, test} from 'bun:test';

import {
  declaresTooMuch,
  MAX_UPLOAD_BODY_BYTES,
  readAtMost,
  sniffImage,
} from '../../lib/photos/upload';

const bytes = (...values: Array<number | string>) =>
  new Uint8Array(
    values.flatMap(value =>
      typeof value === 'string' ? [...new TextEncoder().encode(value)] : value,
    ),
  );

describe('the type comes from the first bytes', () => {
  test('JPEG, PNG and WebP', () => {
    expect(sniffImage(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('jpeg');
    expect(
      sniffImage(bytes(0x89, 'PNG', 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d)),
    ).toBe('png');
    expect(sniffImage(bytes('RIFF', 0, 0, 0, 0, 'WEBPVP8 '))).toBe('webp');
  });

  test('HEIC and HEIF brands, but not AVIF', () => {
    for (const brand of ['heic', 'heix', 'hevc', 'mif1'])
      expect(sniffImage(bytes(0, 0, 0, 0x18, 'ftyp', brand, 0, 0, 0, 0))).toBe(
        'heic',
      );
    expect(sniffImage(bytes(0, 0, 0, 0x18, 'ftypavif', 0, 0, 0, 0))).toBeNull();
  });

  test('anything else, and too few bytes', () => {
    expect(sniffImage(bytes('GIF89a'))).toBeNull();
    expect(
      sniffImage(bytes('<svg xmlns="http://www.w3.org/2000/svg">')),
    ).toBeNull();
    expect(sniffImage(bytes('RIFF', 0, 0, 0, 0, 'AVI '))).toBeNull();
    expect(sniffImage(bytes(0xff, 0xd8))).toBeNull();
    expect(sniffImage(bytes(0x89, 'PNG'))).toBeNull();
    expect(sniffImage(new Uint8Array())).toBeNull();
  });
});

describe('the body limit', () => {
  const declared = (length: string) =>
    new Request('https://matabar.online/api/account/photo', {
      method: 'POST',
      headers: {'content-length': length},
    });

  test('a declared length decides only when it is a number over the limit', () => {
    expect(declaresTooMuch(declared(String(MAX_UPLOAD_BODY_BYTES + 1)))).toBe(
      true,
    );
    expect(declaresTooMuch(declared(String(MAX_UPLOAD_BODY_BYTES)))).toBe(
      false,
    );
    expect(declaresTooMuch(declared('nonsense'))).toBe(false);
  });

  test('reading stops past the limit and cancels the rest', async () => {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(new Uint8Array(4));
      },
      cancel() {
        cancelled = true;
      },
    });
    expect(await readAtMost(body, 10)).toEqual({ok: false, reason: 'too-big'});
    expect(cancelled).toBe(true);
  });

  test('a body within the limit is read whole', async () => {
    const body = new Response(bytes(1, 2, 3, 4, 5)).body;
    expect(await readAtMost(body, 5)).toEqual({
      ok: true,
      bytes: bytes(1, 2, 3, 4, 5),
    });
    expect(await readAtMost(null, 5)).toEqual({
      ok: true,
      bytes: new Uint8Array(),
    });
  });

  test('a body that trickles in past the deadline is cancelled', async () => {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        await new Promise(resolve => setTimeout(resolve, 10));
        controller.enqueue(new Uint8Array(1));
      },
      cancel() {
        cancelled = true;
      },
    });
    expect(await readAtMost(body, 1000, 50)).toEqual({
      ok: false,
      reason: 'slow',
    });
    expect(cancelled).toBe(true);
  });

  test('a read that fails (the browser went away) is its own refusal', async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(4));
        controller.error(new Error('connection reset'));
      },
    });
    expect(await readAtMost(body, 1000)).toEqual({
      ok: false,
      reason: 'aborted',
    });
  });
});
