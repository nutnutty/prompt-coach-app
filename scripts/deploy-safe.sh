#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

MODE="${1:---prod}"
SCOPE="${VERCEL_SCOPE:-nutnuttys-projects}"

if [[ "$MODE" != "--prod" && "$MODE" != "--preview" ]]; then
  echo "Usage: bash ./scripts/deploy-safe.sh [--prod|--preview]"
  exit 1
fi

echo "==> Preflight target validation"
bash ./scripts/verify-vercel-target.sh

echo "==> Quality gates"
npm run lint
npm run test
npm run build

echo "==> Deploying with mode: $MODE (scope: $SCOPE)"
if [[ "$MODE" == "--preview" ]]; then
  npx --yes vercel --yes --scope "$SCOPE"
else
  npx --yes vercel --prod --yes --scope "$SCOPE"
fi
