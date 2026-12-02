import { importX509, type CryptoKey } from "jose"

/** Resolves the verification key for a token header; undefined when unknown. */
export type KeyResolver = (header: { kid?: string }) => Promise<CryptoKey | Uint8Array | undefined>

/** Google's public certificates for Identity Platform session cookies. */
export const SESSION_KEYS_URL = "https://www.googleapis.com/identitytoolkit/v3/relyingparty/publicKeys"

interface GoogleKeysOptions {
  url?: string
  fetch?: (url: string) => Promise<Response>
  importCertificate?: (pem: string) => Promise<CryptoKey>
  now?: () => number
}

/**
 * Fetches Google's session cookie certificates (a JSON map of key id to PEM)
 * and keeps them for the `max-age` the response allows. A key id that is not
 * in the cached set triggers one refetch, for key rotation.
 */
export function googleSessionKeys({
  url = SESSION_KEYS_URL,
  fetch: fetcher = (u) => fetch(u),
  importCertificate = (pem) => importX509(pem, "RS256"),
  now = Date.now,
}: GoogleKeysOptions = {}): KeyResolver {
  let keys = new Map<string, CryptoKey>()
  let expiresAt = 0
  let pending: Promise<void> | undefined

  async function refresh(): Promise<void> {
    const response = await fetcher(url)
    if (!response.ok) throw new Error(`session keys: HTTP ${response.status}`)
    const body = (await response.json()) as Record<string, unknown>
    const next = new Map<string, CryptoKey>()
    for (const [kid, pem] of Object.entries(body)) {
      if (typeof pem === "string") next.set(kid, await importCertificate(pem))
    }
    const maxAge = /max-age=(\d+)/.exec(response.headers.get("cache-control") ?? "")?.[1]
    keys = next
    expiresAt = now() + Number(maxAge ?? 0) * 1000
  }

  async function load(force: boolean): Promise<void> {
    if (!force && now() < expiresAt) return
    pending ??= refresh().finally(() => {
      pending = undefined
    })
    await pending
  }

  return async ({ kid }) => {
    if (!kid) return undefined
    await load(false)
    if (!keys.has(kid)) await load(true)
    return keys.get(kid)
  }
}
