import {generateKeyPair, SignJWT, type CryptoKey} from 'jose';

import type {KeyResolver} from '../../lib/auth/keys';

export const projectId = 'matabar-online-prod';
export const NOW = new Date('2026-12-02T12:00:00Z');
export const nowSeconds = Math.floor(NOW.getTime() / 1000);

/** A signing key pair standing in for Google's, generated per test run. */
export async function testKeys(kid = 'test-key') {
  const {privateKey, publicKey} = await generateKeyPair('RS256');
  const keys: KeyResolver = async header =>
    header.kid === kid ? publicKey : undefined;
  return {kid, privateKey, publicKey, keys};
}

interface TokenOptions {
  privateKey: CryptoKey;
  kid: string;
  claims?: Record<string, unknown>;
  issuer?: string;
  audience?: string;
  subject?: string;
  issuedAt?: number;
  expiresAt?: number;
  alg?: string;
}

/** A session cookie shaped like the ones Identity Platform issues. */
export function sessionToken({
  privateKey,
  kid,
  claims = {},
  issuer = `https://session.firebase.google.com/${projectId}`,
  audience = projectId,
  subject = 'uid-123',
  issuedAt = nowSeconds - 60,
  expiresAt = nowSeconds + 14 * 24 * 3600,
  alg = 'RS256',
}: TokenOptions): Promise<string> {
  return new SignJWT({
    auth_time: nowSeconds - 120,
    email: 'person@example.com',
    email_verified: true,
    name: 'Test Person',
    picture: 'https://example.com/p.png',
    ...claims,
  })
    .setProtectedHeader({alg, kid})
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject(subject)
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiresAt)
    .sign(privateKey);
}
