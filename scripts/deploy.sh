#!/usr/bin/env bash
# Pull latest main from GitHub and rebuild the production stack.
# Run on the Ubuntu server from the project root:
#   ./scripts/deploy.sh
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

BRANCH="${DEPLOY_BRANCH:-main}"

if [[ ! -f .env ]]; then
  echo "Missing .env in project root. Copy .env.example and set secrets first."
  exit 1
fi

echo "==> Fetching origin/${BRANCH}"
git fetch origin "${BRANCH}"
git checkout "${BRANCH}"
git pull --ff-only origin "${BRANCH}"

echo "==> Rebuilding containers"
docker compose up -d --build

echo "==> Applying database schema"
docker compose exec -T app npx prisma db push

echo "==> Deploy complete"
docker compose ps
