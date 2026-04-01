#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROJECT_FILE="$ROOT_DIR/.vercel/project.json"

EXPECTED_PROJECT="${EXPECTED_VERCEL_PROJECT:-prompt-coach-app}"
EXPECTED_ORG="${EXPECTED_VERCEL_ORG:-team_GFXAvxjE1e9EfSruNynbL7RO}"
BLOCKED_PROJECT="${BLOCKED_VERCEL_PROJECT:-claude-coach-app}"

if [[ ! -f "$PROJECT_FILE" ]]; then
  echo "ERROR: Missing .vercel/project.json"
  echo "Run: npx vercel link --yes --project $EXPECTED_PROJECT --scope nutnuttys-projects"
  exit 1
fi

PROJECT_NAME="$(node -e 'const fs=require("fs"); const p=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); process.stdout.write(p.projectName||"");' "$PROJECT_FILE")"
ORG_ID="$(node -e 'const fs=require("fs"); const p=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); process.stdout.write(p.orgId||"");' "$PROJECT_FILE")"

if [[ "$PROJECT_NAME" == "$BLOCKED_PROJECT" ]]; then
  echo "ERROR: Linked project is blocked: $PROJECT_NAME"
  echo "Refusing deploy to protect legacy production."
  exit 1
fi

if [[ "$PROJECT_NAME" != "$EXPECTED_PROJECT" ]]; then
  echo "ERROR: Linked project mismatch."
  echo "Expected: $EXPECTED_PROJECT"
  echo "Current:  $PROJECT_NAME"
  echo "Run: npx vercel link --yes --project $EXPECTED_PROJECT --scope nutnuttys-projects"
  exit 1
fi

if [[ -n "$EXPECTED_ORG" && "$ORG_ID" != "$EXPECTED_ORG" ]]; then
  echo "ERROR: orgId mismatch."
  echo "Expected: $EXPECTED_ORG"
  echo "Current:  $ORG_ID"
  exit 1
fi

echo "OK: Verified deploy target => $PROJECT_NAME ($ORG_ID)"
