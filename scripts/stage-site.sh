#!/usr/bin/env bash
# Post-build staging of dist/ (§3.9 rule 2): applies theme.name and seo.indexable from wrangler.jsonc vars
# of the target environment, and writes dist/_headers (security headers + CSP; X-Robots-Tag only while not indexable).
# Usage: scripts/stage-site.sh [env]   (default: staging)
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
env_name="${1:-staging}"
out="$root/dist"
[[ -f "$out/index.html" ]] || { echo "dist/ not built; run the vite builds first" >&2; exit 1; }

read -r theme indexable < <(node -e '
  const fs=require("fs");
  const src=fs.readFileSync(process.argv[1],"utf8").replace(/^\s*\/\/.*$/gm,"");
  const cfg=JSON.parse(src); const env=process.argv[2];
  const vars=(env && env!=="production" ? cfg.env?.[env]?.vars : cfg.vars) ?? cfg.vars;
  process.stdout.write(`${vars.THEME_NAME} ${vars.SEO_INDEXABLE}\n`);
' "$root/wrangler.jsonc" "$env_name")

case "$theme" in
  ember)  fonts="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;1,400&family=Inter:wght@400;500;600&display=optional" ;;
  field)  fonts="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600&display=optional" ;;
  harbor) fonts="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Manrope:wght@400;500;600&display=optional" ;;
  *) echo "unknown theme.name '$theme'" >&2; exit 1 ;;
esac

count=0
while IFS= read -r -d '' f; do
  # Values go through the environment: a font URL contains "@", which Perl would interpolate inside the program text.
  THEME="$theme" FONTS="$fonts" perl -0pi -e 's/<html lang="en" data-theme="[a-z]+">/<html lang="en" data-theme="$ENV{THEME}">/; s#(<link rel="stylesheet" data-theme-fonts href=")[^"]*#$1$ENV{FONTS}#' "$f"
  count=$((count+1))
done < <(find "$out" -name '*.html' -print0)

csp="default-src 'self'; script-src 'self' https://challenges.cloudflare.com https://*.clerk.accounts.dev https://clerk.wellservednyc.com; connect-src 'self' https://*.clerk.accounts.dev https://clerk.wellservednyc.com https://challenges.cloudflare.com; frame-src 'self' blob: https://challenges.cloudflare.com; img-src 'self' data: blob: https://img.clerk.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
{
  echo "/*"
  [[ "$indexable" == "true" ]] || echo "  X-Robots-Tag: noindex, nofollow"
  echo "  X-Content-Type-Options: nosniff"
  echo "  X-Frame-Options: DENY"
  echo "  Referrer-Policy: strict-origin-when-cross-origin"
  echo "  Content-Security-Policy: $csp"
  echo "/assets/build/*"
  echo "  Cache-Control: public, max-age=31536000, immutable"
} > "$out/_headers"
echo "staged $(find "$out" -type f | wc -l | tr -d ' ') files ($count html) theme=$theme indexable=$indexable env=$env_name"
