#!/usr/bin/env bash
# Build the apps/home image and prove it: it serves the landing page with its
# security headers, an enforced CSP with a fresh nonce on its scripts (and
# the /__/auth/ Firebase helper without the headers),
# /.well-known/security.txt, a /docs page and its search, lib/photos
# re-encodes a tiny fixture with the image's own sharp (photo-smoke.ts), and
# the image holds no Node (the only `node` is the symlink to bun that the
# official Bun image ships for scripts with a node shebang). Run from the repo
# root.
set -euo pipefail
# Keep `set -e` inside command substitutions (ShellCheck SC2311).
shopt -s inherit_errexit

readonly tag="home-smoke:$$"
readonly name="home-smoke-$$"
# The host directory that carries lib/photos into the container; set in main.
photo_dir=""

# Remove the smoke container, image and photo directory; runs on every exit.
# Globals: name, tag, photo_dir
cleanup() {
  docker rm -f "${name}" > /dev/null 2>&1 || true
  docker rmi "${tag}" > /dev/null 2>&1 || true
  [[ -z "${photo_dir}" ]] || rm -rf "${photo_dir}"
}

# Print the nonce of the Content-Security-Policy header in a curl dump.
# Arguments: the response headers (and body), as curl -D - prints them
# Outputs: the nonce on stdout, nothing when there is none
nonce_of() {
  sed -n "s/^content-security-policy:.*'nonce-\([^']*\)'.*/\1/Ip" <<< "$1" \
    | head -n1
}

# Build, run and probe the image; exits non-zero on the first failed check.
# Globals: name, tag, photo_dir (set)
# Outputs: progress on stdout, the reason for a failure on stderr
main() {
  local port body www user headers txt h auth docs search photo page first
  local second photo_headers
  trap cleanup EXIT

  docker build -f apps/home/Dockerfile -t "${tag}" .
  docker run -d --name "${name}" -p 127.0.0.1::8080 "${tag}" > /dev/null
  port="$(docker port "${name}" 8080/tcp | head -n1 | sed 's/.*://')"

  body=""
  for _ in $(seq 1 30); do
    if body="$(curl -fsS "http://127.0.0.1:${port}/" 2> /dev/null)"; then break; fi
    sleep 1
  done
  grep -q "matabar.online" <<< "${body}" || {
    echo "landing page did not contain the heading" >&2
    docker logs "${name}" >&2
    exit 1
  }

  # www redirects to the apex (the Host header is what Cloud Run forwards).
  www="$(curl -sS -o /dev/null -w '%{http_code} %{redirect_url}' -H "Host: www.matabar.online" "http://127.0.0.1:${port}/x?y=1")"
  [[ "${www}" == "308 https://matabar.online/x?y=1" ]] || {
    echo "www did not redirect to the apex: ${www}" >&2
    exit 1
  }

  # The security headers are on the page, and security.txt is served.
  headers="$(curl -fsS -o /dev/null -D - "http://127.0.0.1:${port}/")"
  for h in strict-transport-security content-security-policy \
    reporting-endpoints x-frame-options x-content-type-options \
    referrer-policy permissions-policy; do
    grep -qi "^${h}:" <<< "${headers}" || {
      echo "the landing page has no ${h} header" >&2
      exit 1
    }
  done
  # The policy is enforced with a fresh nonce per request (proxy.ts), allows
  # no inline script without it, and the page's scripts carry it.
  first="$(nonce_of "${headers}")"
  page="$(curl -fsS -D - "http://127.0.0.1:${port}/")"
  second="$(nonce_of "${page}")"
  if [[ -z "${first}" || -z "${second}" || "${first}" == "${second}" ]] \
    || grep -qi "^content-security-policy:.*script-src[^;]*'unsafe-inline'" \
      <<< "${headers}" \
    || ! grep -qF "nonce=\"${second}\"" <<< "${page}"; then
    echo "the landing page's CSP is not enforced with a fresh nonce" >&2
    exit 1
  fi
  # The profile photo keeps its own policy, without scripts at all.
  photo_headers="$(curl -sS -o /dev/null -D - \
    "http://127.0.0.1:${port}/api/account/photo")"
  if ! grep -qi "^content-security-policy: default-src 'none'; frame-ancestors 'none'" \
    <<< "${photo_headers}"; then
    echo "the profile photo does not get its own policy" >&2
    exit 1
  fi
  # The Firebase helper under /__/auth/ must not get them: /login frames it.
  # Its response comes from firebaseapp.com (or is a 500 without network), so
  # only a header unique to this app's rule is checked. A stalled upstream
  # gives up after 15 s with no headers, which cannot hide a wrong match.
  auth="$(curl -sS --max-time 15 -o /dev/null -D - \
    "http://127.0.0.1:${port}/__/auth/iframe" || true)"
  # Nor the proxy's policy: a nonce in its CSP could come only from proxy.ts.
  if grep -qi '^reporting-endpoints: csp="/api/csp-report"' <<< "${auth}" \
    || grep -qi "^content-security-policy:.*'nonce-" <<< "${auth}"; then
    echo "the Firebase helper got the site's security headers" >&2
    exit 1
  fi
  # The docs are built into the image from docs/.
  # The page is captured first: grep -q would stop reading at the first match
  # and fail curl, and with it the pipeline, on a page larger than a pipe.
  docs="$(curl -fsS "http://127.0.0.1:${port}/docs/infrastructure/approval-gate")"
  if ! grep -q "Approval gate" <<< "${docs}"; then
    echo "the docs page /docs/infrastructure/approval-gate is not served" >&2
    exit 1
  fi
  # The search route answers from an index built from the same pages.
  search="$(curl -fsS "http://127.0.0.1:${port}/api/search?query=approval")"
  if ! grep -qi "approval" <<< "${search}"; then
    echo "the docs search /api/search finds nothing for 'approval'" >&2
    exit 1
  fi
  txt="$(curl -fsS "http://127.0.0.1:${port}/.well-known/security.txt")"
  if ! grep -q "^Contact: https://" <<< "${txt}" \
    || ! grep -q "^Expires: " <<< "${txt}"; then
    echo "security.txt has no Contact or Expires" >&2
    exit 1
  fi

  # lib/photos runs in the image with its native sharp: the script, the
  # module and the framing arithmetic it imports go into one directory owned
  # by the container's user.
  photo_dir="$(mktemp -d)"
  cp apps/home/scripts/photo-smoke.ts "${photo_dir}/photo-smoke.ts"
  cp apps/home/lib/photos/index.ts "${photo_dir}/photos.ts"
  cp apps/home/lib/photos/framing.ts "${photo_dir}/framing.ts"
  docker exec "${name}" mkdir /tmp/photo-smoke
  docker cp "${photo_dir}/." "${name}:/tmp/photo-smoke"
  # --no-install: Bun must resolve sharp from the image, never fetch it; the
  # timeout turns a hang into a failure with its output.
  if ! photo="$(timeout 120 docker exec "${name}" \
    bun --bun --no-install /tmp/photo-smoke/photo-smoke.ts)"; then
    echo "lib/photos failed inside the image" >&2
    exit 1
  fi
  echo "${photo}"

  if ! user="$(docker exec "${name}" id -un)" || [[ "${user}" != "bun" ]]; then
    echo "container does not run as the bun user" >&2
    exit 1
  fi

  # Every executable named node must resolve to bun.
  docker exec "${name}" sh -c '
    found=$(find / -xdev -name node \( -type f -o -type l \) 2>/dev/null | grep -v "^/proc" | grep -v node_modules || true)
    for f in $found; do
      [ "$(readlink -f "$f")" = "/usr/local/bin/bun" ] || { echo "real node found: $f" >&2; exit 1; }
    done
    [ -z "$(find / -xdev -name "libnode*" 2>/dev/null)" ] || { echo "libnode found" >&2; exit 1; }
  '
  echo "image ok: security headers on the page (not on /__/auth/), security.txt, /docs, photos, no Node"
}

main "$@"
