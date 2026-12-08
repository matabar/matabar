# DNS

`dns/matabar-online` publishes a public zone for `matabar.online` with DNSSEC
(ECDSA P-256, NSEC3). The record map points the apex at the four Cloud Run A and
AAAA addresses (the `resource_records` of the `cloud-run/apex-domain` mapping)
and `www` at `ghs.googlehosted.com.` (`cloud-run/www-domain`). Since the cutover
of [#66](https://github.com/matabar/matabar/issues/66) both names are served by
Cloud Run.

Every name in this zone must serve HTTPS only: the site sends HSTS with
`includeSubDomains` and `preload`, so browsers refuse plain HTTP on
`matabar.online` and on every subdomain, including ones added later
([Security headers](../apps/home.md#security-headers), "HSTS preload"). A new
web record points only at something that serves a valid certificate.

The apex TXT record set (`apex_txt`, TTL 300) holds the
`google-site-verification=` token that makes the apply service account a
verified owner of `matabar.online` (see
[Cloud Run foundation](cloud-run-foundation.md)). It was created by hand on
2026-12-02 and adopted by an `import` block that the unit generates into
`imports.tf`, so the generic `dns-zone` module has no `matabar.online`-specific
code. The token belongs to the apply identity: do not replace it with the
`google_site_verification_token` data source, which returns a token for whoever
runs the plan (the plan identity would get a different value, and every plan
would show a change). Cloud DNS allows one record set per name and type, so
every apex TXT value goes into this set.

`enable_email_forwarding` is `false`. Set it to `true` to publish ImprovMX MX
records (`10 mx1.improvmx.com.`, `20 mx2.improvmx.com.`) and SPF
`v=spf1 include:spf.improvmx.com ~all`; the SPF string is added to the
`apex_txt` record set next to the verification token. That flag does not create
an ImprovMX account; aliases are configured there. Namecheap email forwarding
stops working once the domain's name servers leave Namecheap. Leave the flag off
until a forwarder is chosen.

The project unit enables `dns.googleapis.com`. The plan service account gets
`roles/dns.reader` and the apply service account gets `roles/dns.admin`.
