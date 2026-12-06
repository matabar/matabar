const isControl = (c: string) => {
  const code = c.charCodeAt(0);
  return code < 0x20 || (code >= 0x7f && code <= 0x9f);
};

/**
 * Turns an untrusted `return` value into an address on `domain` or one of its
 * subdomains, over HTTPS, without credentials. Anything else, including
 * protocol-relative (`//evil.example`) and backslash tricks, gives `fallback`.
 * A path such as `/account` is resolved against `https://<domain>`.
 */
export function safeReturnUrl(
  value: string | null | undefined,
  domain: string,
  fallback = `https://${domain}/`,
): string {
  if (!value) return fallback;
  // Browsers treat "\" like "/" in URLs; reject it rather than reason about it.
  // Control characters (tabs, newlines) are stripped by URL parsers; reject them too.
  if (value.includes('\\') || [...value].some(isControl)) return fallback;

  const isPath = value.startsWith('/') && !value.startsWith('//');
  let url: URL;
  try {
    url = isPath ? new URL(value, `https://${domain}`) : new URL(value);
  } catch {
    return fallback;
  }

  if (url.protocol !== 'https:') return fallback;
  if (url.username || url.password) return fallback;
  if (url.port) return fallback;
  const host = url.hostname.toLowerCase();
  if (host !== domain && !host.endsWith(`.${domain}`)) return fallback;
  return url.toString();
}

/** The login address with a checked `return` parameter. */
export function loginUrl(
  returnTo: string,
  config: {loginUrl: string; domain: string},
): string {
  const url = new URL(config.loginUrl);
  url.searchParams.set('return', safeReturnUrl(returnTo, config.domain));
  return url.toString();
}

/**
 * The address the visitor asked for. TLS ends in front of Cloud Run (and most
 * proxies), so `request.url` says `http:`; the session cookie is `Secure`, so
 * the public scheme is always HTTPS. The host comes from the `Host` header.
 */
export function publicUrl(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get('host') ?? url.host;
  return `https://${host}${url.pathname}${url.search}`;
}
