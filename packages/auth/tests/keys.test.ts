import { describe, expect, test } from "bun:test"
import type { CryptoKey } from "jose"

import { googleSessionKeys } from "../src/keys"

// Certificates are stood in for by their PEM text; importCertificate is faked
// so the test needs no X.509 fixture.
function setup(bodies: Record<string, string>[], maxAge = 3600) {
  let clock = 0
  const calls: string[] = []
  const resolver = googleSessionKeys({
    url: "https://keys.test/",
    now: () => clock,
    fetch: async (url) => {
      calls.push(url)
      const body = bodies[Math.min(calls.length - 1, bodies.length - 1)]
      return new Response(JSON.stringify(body), { headers: { "cache-control": `public, max-age=${maxAge}` } })
    },
    importCertificate: async (pem) => ({ pem }) as unknown as CryptoKey,
  })
  return {
    resolver,
    calls,
    advance: (ms: number) => {
      clock += ms
    },
  }
}

const pemOf = (key: unknown) => (key as { pem: string } | undefined)?.pem

describe("googleSessionKeys", () => {
  test("fetches once and serves from cache within max-age", async () => {
    const { resolver, calls, advance } = setup([{ a: "PEM-A" }])
    expect(pemOf(await resolver({ kid: "a" }))).toBe("PEM-A")
    advance(1000)
    expect(pemOf(await resolver({ kid: "a" }))).toBe("PEM-A")
    expect(calls).toHaveLength(1)
  })

  test("refetches after max-age", async () => {
    const { resolver, calls, advance } = setup([{ a: "PEM-A" }, { a: "PEM-A2" }])
    await resolver({ kid: "a" })
    advance(3601 * 1000)
    expect(pemOf(await resolver({ kid: "a" }))).toBe("PEM-A2")
    expect(calls).toHaveLength(2)
  })

  test("refetches once for an unknown key id (rotation)", async () => {
    const { resolver, calls } = setup([{ a: "PEM-A" }, { a: "PEM-A", b: "PEM-B" }])
    await resolver({ kid: "a" })
    expect(pemOf(await resolver({ kid: "b" }))).toBe("PEM-B")
    expect(await resolver({ kid: "c" })).toBeUndefined()
    expect(calls).toHaveLength(3)
  })

  test("returns undefined without a key id", async () => {
    const { resolver, calls } = setup([{ a: "PEM-A" }])
    expect(await resolver({})).toBeUndefined()
    expect(calls).toHaveLength(0)
  })

  test("fails closed on an HTTP error", async () => {
    const resolver = googleSessionKeys({ fetch: async () => new Response("", { status: 500 }) })
    expect(resolver({ kid: "a" })).rejects.toThrow("HTTP 500")
  })
})
