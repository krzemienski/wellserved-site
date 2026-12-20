#!/usr/bin/env bash
# Deploy the staged site to Cloudflare Pages (project: wellserved).
# Auth: CLOUDFLARE_API_TOKEN in the environment, else the macOS Keychain item
# "cloudflare-api-token", else an existing `npx wrangler login` session.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
project="${CF_PAGES_PROJECT:-wellserved}"
"$root/scripts/stage-site.sh"
export WRANGLER_HIDE_BANNER=true
if [[ -z "${CLOUDFLARE_API_TOKEN:-}" ]] && token="$(security find-generic-password -a "$USER" -s cloudflare-api-token -w 2>/dev/null)"; then
  export CLOUDFLARE_API_TOKEN="$token"
fi
projects="$(npx -y wrangler@4 pages project list --json)"
if ! grep -q "\"$project\"" <<<"$projects"; then
  npx -y wrangler@4 pages project create "$project" --production-branch main
fi
npx -y wrangler@4 pages deploy "$root/dist" --project-name "$project" --branch main --commit-dirty=true
