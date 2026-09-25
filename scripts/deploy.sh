#!/usr/bin/env bash
# Pull latest main from GitHub and rebuild the production stack.
# Run on the Ubuntu server from the project root:
#   ./scripts/deploy.sh
#
# Server-local docker-compose.yml is preserved across pulls (env wiring, ports, etc.).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

BRANCH="${DEPLOY_BRANCH:-main}"
COMPOSE_FILE="docker-compose.yml"
COMPOSE_BACKUP="$(mktemp)"

if [[ ! -f .env ]]; then
  echo "Missing .env in project root. Copy .env.example and set secrets first."
  exit 1
fi

cleanup() {
  rm -f "${COMPOSE_BACKUP}"
}
trap cleanup EXIT

echo "==> Fetching origin/${BRANCH}"
git fetch origin "${BRANCH}"
git checkout "${BRANCH}"

# Keep server-specific compose (tokens wiring, overrides) — do not overwrite from GitHub.
if [[ -f "${COMPOSE_FILE}" ]]; then
  cp -a "${COMPOSE_FILE}" "${COMPOSE_BACKUP}"
  echo "==> Backed up server ${COMPOSE_FILE}"
fi

# Drop local modifications that would block ff-only pull (compose restored after).
git checkout -- "${COMPOSE_FILE}" 2>/dev/null || true
git pull --ff-only origin "${BRANCH}"

if [[ -f "${COMPOSE_BACKUP}" ]]; then
  cp -a "${COMPOSE_BACKUP}" "${COMPOSE_FILE}"
  echo "==> Restored server ${COMPOSE_FILE}"
fi

echo "==> Rebuilding containers"
docker compose up -d --build

echo "==> Applying database schema"
docker compose exec -T app npx prisma db push

echo "==> Deploy complete"
docker compose ps
