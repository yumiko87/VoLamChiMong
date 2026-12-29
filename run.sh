#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

PORT="${PORT:-3100}"
if [[ "${1:-}" == "--podman" ]]; then
  exec podman compose --env-file .env -f deploy/compose.yaml up -d --build
fi
if [[ "${1:-}" == "--test" ]]; then
  npm run build && npm test
  if [[ -d runtime/mongchiton-runtime ]]; then
    (cd runtime/mongchiton-runtime && npm test)
  fi
  exit 0
fi
if [[ "${1:-}" == "--v2-lite" ]]; then
  [[ -d node_modules ]] || npm install
  npm run build
  export PORT HOST=127.0.0.1 ADMIN_LOCAL=1 OFFLINE=1 CAPTCHA_PROVIDER=pow
  exec node apps/game-server/dist/dev-all.js
fi

RT="runtime/mongchiton-runtime"
[[ -d "$RT" ]] || { echo "Missing $RT"; exit 1; }
[[ -d "$RT/node_modules" ]] || (cd "$RT" && npm ci --no-audit --no-fund)
mkdir -p local-data
READABLE=0
if [[ "${1:-}" == "--readable" ]]; then READABLE=1; shift; fi
export PORT STATE_FILE="$PWD/local-data/vlcm-state.json" OFFLINE=1 ADMIN_LOCAL=1 CLIENT_READABLE="$READABLE"
echo "[vlcm] Portal: http://localhost:${PORT}/  | Game: http://localhost:${PORT}/choi/  | Admin: http://localhost:${PORT}/admin/"
cd "$RT"
exec node server/index.cjs
