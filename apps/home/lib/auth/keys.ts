import {importX509, type CryptoKey} from 'jose';

/** Resolves the verification key for a token header; undefined when unknown. */
export type KeyResolver = (header: {
  kid?: string;
}) => Promise<CryptoKey | Uint8Array | undefined>;

/** Google's public certificates for Identity Platform session cookies. */
export const SESSION_KEYS_URL =
  'https://www.googleapis.com/identitytoolkit/v3/relyingparty/publicKeys';

interface GoogleKeysOptions {
  url?: string;
  fetch?: (url: string) => Promise<Response>;
  importCertificate?: (pem: string) => Promise<CryptoKey>;
  now?: () => number;
}

/** Shortest time keys are cached, whatever the response says. */
const MIN_CACHE_MS = 5 * 60 * 1000;
/** Unknown key ids, and failed fetches, trigger at most one fetch per minute. */
const REFRESH_COOLDOWN_MS = 60 * 1000;

/**
 * Fetches Google's session cookie certificates (a JSON map of key id to PEM)
 * and keeps them for the `max-age` the response allows (at least five
 * minutes). An unknown key id triggers a refetch, for key rotation, but at most
 * once a minute, so forged key ids cannot make every request call Google (a cookie
 * signed with a key published within that minute is rejected until then; Google
 * publishes keys before using them). Concurrent callers share one fetch. A
 * failed fetch keeps the last good keys.
 */
export function googleSessionKeys({
  url = SESSION_KEYS_URL,
  fetch: fetcher = u => fetch(u),
  importCertificate = pem => importX509(pem, 'RS256'),
  now = Date.now,
}: GoogleKeysOptions = {}): KeyResolver {
  let keys = new Map<string, CryptoKey>();
  let expiresAt = 0;
  let lastFetchAt = Number.NEGATIVE_INFINITY;
  let pending: Promise<void> | undefined;

  async function refresh(): Promise<void> {
    lastFetchAt = now();
    const response = await fetcher(url);
    if (!response.ok) throw new Error(`session keys: HTTP ${response.status}`);
    const body = (await response.json()) as Record<string, unknown>;
    const next = new Map<string, CryptoKey>();
    for (const [kid, pem] of Object.entries(body)) {
      if (typeof pem === 'string') next.set(kid, await importCertificate(pem));
    }
    const maxAge = Number(
      /max-age=(\d+)/.exec(response.headers.get('cache-control') ?? '')?.[1] ??
        0,
    );
    keys = next;
    expiresAt = now() + Math.max(maxAge * 1000, MIN_CACHE_MS);
  }

  async function settle(fetching: Promise<void>): Promise<void> {
    try {
      await fetching;
    } catch (error) {
      // Keep serving the last good keys; with none, fail closed.
      if (keys.size === 0) throw error;
    }
  }

  async function load(force: boolean): Promise<void> {
    // Join a fetch that is already running (cold start, rotation) rather than
    // returning before it lands.
    if (pending) return settle(pending);
    const stale = now() >= expiresAt;
    if (!force && !stale) return;
    // Within the cooldown, keep what we have (possibly nothing) instead of fetching.
    if (now() - lastFetchAt < REFRESH_COOLDOWN_MS) return;
    pending = refresh().finally(() => {
      pending = undefined;
    });
    return settle(pending);
  }

  return async ({kid}) => {
    if (!kid) return undefined;
    await load(false);
    if (!keys.has(kid)) await load(true);
    return keys.get(kid);
  };
}
