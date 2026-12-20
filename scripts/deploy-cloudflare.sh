#!/usr/bin/env bash
# Deploy the staged site to Cloudflare as a Worker with static assets (see wrangler.jsonc).
# Cloudflare Pages is now part of Workers: `wrangler pages ...` delegates to this same flow.
# Auth: CLOUDFLARE_API_TOKEN in the environment, else the macOS Keychain item
# "cloudflare-api-token", else an existing `npx wrangler login` session.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
"$root/scripts/stage-site.sh"
export WRANGLER_HIDE_BANNER=true
if [[ -z "${CLOUDFLARE_API_TOKEN:-}" ]] && token="$(security find-generic-password -a "$USER" -s cloudflare-api-token -w 2>/dev/null)"; then
  export CLOUDFLARE_API_TOKEN="$token"
fi
cd "$root"
npx -y wrangler@4 deploy
