#!/usr/bin/env bash
# Build, migrate and deploy to the STAGING Worker only (wellserved-staging). Never touches the production Worker.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
export WRANGLER_HIDE_BANNER=true
npx vite build --config vite.site.config.ts --logLevel warn
npx vite build --config vite.app.config.ts --logLevel warn
bash scripts/stage-site.sh staging
npx wrangler d1 migrations apply wellserved-staging --env staging --remote
npx wrangler deploy --env staging
