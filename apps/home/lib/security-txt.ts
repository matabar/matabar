// /.well-known/security.txt (RFC 9116, #194). The site names no mailbox (the
// privacy page has no contact address by design, #64), so the contact is
// GitHub's private vulnerability reporting for the repository. That reporting
// is off today, so the address opens no form until #202 turns it on.

/** Where to report a vulnerability. */
export const SECURITY_CONTACT =
  'https://github.com/matabar/matabar/security/advisories/new';

/** How long a served file stays valid; RFC 9116 asks for under a year. */
export const SECURITY_TXT_VALID_DAYS = 180;

/**
 * The file's text. `Expires` counts from `now`: the route is prerendered at
 * build time and every merge to main builds and deploys the image, so the
 * date moves forward with each deploy and only lapses if the site stops being
 * deployed for half a year.
 */
export function securityTxt(now: Date): string {
  const expires = new Date(
    now.getTime() + SECURITY_TXT_VALID_DAYS * 24 * 60 * 60 * 1000,
  );
  expires.setUTCHours(0, 0, 0, 0);
  return [
    `Contact: ${SECURITY_CONTACT}`,
    `Expires: ${expires.toISOString().replace('.000Z', 'Z')}`,
    'Preferred-Languages: en',
    'Canonical: https://matabar.online/.well-known/security.txt',
    '',
  ].join('\n');
}
