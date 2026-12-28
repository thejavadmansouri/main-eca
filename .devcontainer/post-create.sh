#!/usr/bin/env bash
set -euo pipefail

echo "🔧 Initializing Kardo (Warehouse OS) Codespaces environment..."

# 1. Enable repository git hooks
git config core.hooksPath .githooks

# 2. Install workspace dependencies
npm ci --no-audit --fund=false --allow-remote=all
npm --prefix "test blum" ci --no-audit --fund=false --allow-remote=all

# 3. Initialize isolated .env files if missing (never overwrite existing local config)
PG_HOST="${KARDO_PG_HOST:-postgres}"
PG_PORT="${KARDO_PG_PORT:-5432}"
PG_USER="${KARDO_PG_USER:-kardo}"
PG_PASS="${KARDO_PG_PASS:-kardo_dev_password}"
PG_DB="${KARDO_PG_DB:-warehouse_os_dev}"
DB_URL="postgresql://${PG_USER}:${PG_PASS}@${PG_HOST}:${PG_PORT}/${PG_DB}?schema=public&connection_limit=8&pool_timeout=20"

if [ ! -f .env ]; then
  cat > .env <<EOF
DATABASE_URL="${DB_URL}"
EOF
  echo "✅ Created root .env"
fi

if [ ! -f apps/api/.env ]; then
  JWT_SECRET_VALUE=$(node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))")
  cat > apps/api/.env <<EOF
DATABASE_URL="${DB_URL}"
JWT_SECRET="${JWT_SECRET_VALUE}"
AUTO_CONFIRM_ENABLED=false
CORS_ORIGINS=""
SMS_PROVIDER=""
SMS_DAILY_CAP=200
STUDIO_AGENT_PROVIDER=disabled
WEB_PUBLIC_URL="http://localhost:3001"
TELEGRAM_BOT_ENABLED=false
# Dev-only initial admin password (used only when no ADMIN user exists in the isolated dev DB)
ADMIN_INITIAL_PASSWORD="KardoDev!2026"
EOF
  echo "✅ Created apps/api/.env with a unique JWT_SECRET"
fi

# 4. Generate Prisma client, apply migrations, and seed safe dev baseline data
npm run db:generate
npx prisma migrate deploy
npx ts-node --project apps/api/tsconfig.json apps/api/prisma/seed.ts
npx ts-node --project apps/api/tsconfig.json apps/api/prisma/seed-dev.ts

# 5. Build shared workspace packages required by API & Web
npm run build:wood-engine
npm run build:studio-agent-core

echo ""
echo "🎉 Kardo Codespaces environment is ready!"
echo "   Start API: npm run dev:api   (port 3000)"
echo "   Start Web: npm run dev:web   (port 3001)"
