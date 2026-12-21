#!/usr/bin/env bash
# G9: Lighthouse mobile (default simulated throttling) — LCP ≤ 2.5 s and CLS ≤ 0.1. Usage: e2e/g9.sh <step> <runs> <path>...
set -euo pipefail
step="$1"; runs="$2"; shift 2
base="${BASE_URL:-https://wellserved-staging.krzemienski.workers.dev}"
out=".claude/evidence/d29ad1e0-38b5-4527-958a-c6576cc373d0/build-step-${step}/g9-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$out"
export CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
for p in "$@"; do
  slug=$(echo "$p" | tr '/' '_' | sed 's/^_*//; s/_*$//'); slug=${slug:-home}
  for i in $(seq 1 "$runs"); do
    npx -y lighthouse@13.9.1 "$base$p" --only-categories=performance --form-factor=mobile --output=json \
      --output-path="$out/$slug-run$i.json" --chrome-flags="--headless=new" --quiet >/dev/null 2>&1
    jq -r --arg s "$slug" --arg i "$i" '"\($s) run\($i): LCP=\(.audits["largest-contentful-paint"].numericValue|floor)ms CLS=\(.audits["cumulative-layout-shift"].numericValue) shifts=\([.audits["layout-shifts"].details.items[]? | "\(.score|.*1000|floor/1000)@\(.node.selector // "?")"] | join(","))"' "$out/$slug-run$i.json"
  done
done | tee "$out/summary.txt"
echo "$out"
