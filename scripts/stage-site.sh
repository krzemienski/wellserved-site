#!/usr/bin/env bash
# Copy only the public site files into dist/ for any static host.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
out="$root/dist"
rm -rf "$out"
mkdir -p "$out"
cp "$root/index.html" "$root/_headers" "$out/"
cp -R "$root/assets" "$out/assets"
cp -R "$root/prd" "$out/prd"
for d in "$root"/option-*/; do
  cp -R "$d" "$out/$(basename "$d")"
done
echo "staged $(find "$out" -type f | wc -l | tr -d ' ') files in $out"
