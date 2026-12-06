import {describe, expect, test} from 'bun:test';
import type {CryptoKey} from 'jose';

import {googleSessionKeys} from '../../lib/auth/keys';

// Certificates are stood in for by their PEM text; importCertificate is faked
// so the test needs no X.509 fixture.
function setup(bodies: Array<Record<string, string>>, maxAge = 3600) {
  let clock = 0;
  const calls: string[] = [];
  const resolver = googleSessionKeys({
    url: 'https://keys.test/',
    now: () => clock,
    fetch: async url => {
      calls.push(url);
      const body = bodies[Math.min(calls.length - 1, bodies.length - 1)];
      return new Response(JSON.stringify(body), {
        headers: {'cache-control': `public, max-age=${maxAge}`},
      });
    },
    importCertificate: async pem => ({pem}) as unknown as CryptoKey,
  });
  return {
    resolver,
    calls,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

const pemOf = (key: unknown) => (key as {pem: string} | undefined)?.pem;

describe('googleSessionKeys', () => {
  test('fetches once and serves from cache within max-age', async () => {
    const {resolver, calls, advance} = setup([{a: 'PEM-A'}]);
    expect(pemOf(await resolver({kid: 'a'}))).toBe('PEM-A');
    advance(1000);
    expect(pemOf(await resolver({kid: 'a'}))).toBe('PEM-A');
    expect(calls).toHaveLength(1);
  });

  test('refetches after max-age', async () => {
    const {resolver, calls, advance} = setup([{a: 'PEM-A'}, {a: 'PEM-A2'}]);
    await resolver({kid: 'a'});
    advance(3601 * 1000);
    expect(pemOf(await resolver({kid: 'a'}))).toBe('PEM-A2');
    expect(calls).toHaveLength(2);
  });

  test('refetches for an unknown key id (rotation), at most once a minute', async () => {
    const {resolver, calls, advance} = setup([
      {a: 'PEM-A'},
      {a: 'PEM-A', b: 'PEM-B'},
    ]);
    await resolver({kid: 'a'});
    expect(await resolver({kid: 'b'})).toBeUndefined(); // within the cooldown: no fetch
    expect(calls).toHaveLength(1);
    advance(61 * 1000);
    expect(pemOf(await resolver({kid: 'b'}))).toBe('PEM-B');
    expect(calls).toHaveLength(2);
  });

  test('forged key ids cannot make every request fetch', async () => {
    const {resolver, calls, advance} = setup([{a: 'PEM-A'}]);
    await resolver({kid: 'a'});
    for (let i = 0; i < 20; i++) {
      advance(1000);
      expect(await resolver({kid: `forged-${i}`})).toBeUndefined();
    }
    expect(calls.length).toBeLessThanOrEqual(2);
  });

  test('caches for at least five minutes when max-age is missing', async () => {
    const {resolver, calls, advance} = setup([{a: 'PEM-A'}], 0);
    await resolver({kid: 'a'});
    advance(4 * 60 * 1000);
    await resolver({kid: 'a'});
    expect(calls).toHaveLength(1);
  });

  test('keeps the last good keys when a refresh fails', async () => {
    let clock = 0;
    let fail = false;
    const resolver = googleSessionKeys({
      now: () => clock,
      fetch: async () =>
        fail
          ? new Response('', {status: 503})
          : new Response(JSON.stringify({a: 'PEM-A'}), {
              headers: {'cache-control': 'max-age=300'},
            }),
      importCertificate: async pem => ({pem}) as unknown as CryptoKey,
    });
    await resolver({kid: 'a'});
    fail = true;
    clock += 301 * 1000;
    expect(pemOf(await resolver({kid: 'a'}))).toBe('PEM-A');
  });

  test('concurrent callers on a cold cache share one fetch and all get the key', async () => {
    let calls = 0;
    const resolver = googleSessionKeys({
      fetch: async () => {
        calls++;
        await new Promise(resolve => setTimeout(resolve, 10));
        return new Response(JSON.stringify({a: 'PEM-A'}), {
          headers: {'cache-control': 'max-age=300'},
        });
      },
      importCertificate: async pem => ({pem}) as unknown as CryptoKey,
    });
    const results = await Promise.all(
      [1, 2, 3, 4].map(() => resolver({kid: 'a'})),
    );
    expect(results.map(pemOf)).toEqual(['PEM-A', 'PEM-A', 'PEM-A', 'PEM-A']);
    expect(calls).toBe(1);
  });

  test('returns undefined without a key id', async () => {
    const {resolver, calls} = setup([{a: 'PEM-A'}]);
    expect(await resolver({})).toBeUndefined();
    expect(calls).toHaveLength(0);
  });

  test('fails closed on an HTTP error', async () => {
    const resolver = googleSessionKeys({
      fetch: async () => new Response('', {status: 500}),
    });
    await expect(resolver({kid: 'a'})).rejects.toThrow('HTTP 500');
  });
});
