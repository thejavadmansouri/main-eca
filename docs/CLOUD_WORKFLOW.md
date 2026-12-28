# Kardo Multi-Agent Cloud & Local Sync Workflow

This document defines how **ChatGPT**, **OpenAI Codex**, and **Google Antigravity** collaborate on Kardo (`thejavadmansouri/main-eca`) in GitHub Codespaces while keeping the owner's local Windows installation (`C:\warehouse-os` / `C:\WarehouseOS`) safe and synchronized.

---

## 1. Git Branching & PR Rules

- **`main` is protected by convention:** Never push directly to `main`, never force-push (`git push --force`), and never merge without owner review and approval.
- **One task = one branch:**
  - `cloud-preview` — integration/preview branch for cloud setup & verification.
  - `codex/<short-task>` — branches created by OpenAI Codex.
  - `antigravity/<short-task>` — branches created by Google Antigravity.
  - `fix/<topic>` or `feat/<topic>` — feature/bugfix branches.
- **Pull Requests:** Every branch targets `main` via a GitHub Pull Request so `.github/workflows/ci.yml` runs `typecheck`, `test`, and `build` before merge.
- **Security Hooks:** Always ensure `.githooks` is active (`git config core.hooksPath .githooks`). Never use `--no-verify`. Never commit `.env`, `storage/`, database dumps, tokens, or secrets.

---

## 2. GitHub Codespaces Environment (2-core, 8 GB RAM)

The `.devcontainer/` stack provisions:
- **Node.js 22** (`mcr.microsoft.com/devcontainers/javascript-node:22`)
- **Isolated PostgreSQL 17** (`postgres:17-alpine` with `shared_buffers=128MB`, `max_connections=50`)
- **Private forwarded ports:** `3000` (NestJS API) and `3001` (Next.js Web)
- **Memory guard:** `NODE_OPTIONS=--max-old-space-size=3072`, `NEXT_TELEMETRY_DISABLED=1`
- **Preview URL routing:**
  - `apps/web/next.config.ts` includes `*.app.github.dev` and `*.github.dev` in `allowedDevOrigins` for Fast Refresh/HMR.
  - `apps/web` proxies browser API & WebSocket calls through `/__kardo_api/*` on port `3001` to `127.0.0.1:3000`, so private port forwarding works seamlessly.
  - `apps/api/src/main.ts` permits `https://<codespace>-<port>.app.github.dev` when `CODESPACES=true` and `CORS_ORIGINS` is unset.

### Running in Codespaces

```bash
# Terminal 1 — NestJS API (:3000)
npm run dev:api

# Terminal 2 — Next.js Web (:3001)
npm run dev:web
```

Initial dev admin username: `admin` (password configured in `apps/api/.env` by `.devcontainer/post-create.sh` for the isolated dev DB only).

---

## 3. Safe Local Windows Sync (`C:\warehouse-os`)

When PRs are approved and merged into `main`, update your local Windows laptop **without touching your local database data, `.env`, or `storage/`**:

1. **Back up your local PostgreSQL database first** (outside the repo, e.g., `C:\WarehouseOS\backups\`):
   ```powershell
   pg_dump -U postgres -Fc warehouse_os > "C:\WarehouseOS\backups\pre_sync_$(Get-Date -Format yyyyMMdd_HHmm).dump"
   ```
2. **Check local status before pulling:**
   ```powershell
   cd C:\warehouse-os
   git status
   ```
   If you have local uncommitted edits, stash or commit them to a local branch first:
   ```powershell
   git stash push -m "local-wip-before-sync"
   ```
3. **Pull approved `main` changes:**
   ```powershell
   git checkout main
   git pull origin main
   ```
4. **Update dependencies, Prisma client, and apply migrations safely (NO `migrate reset`, NO `db push`):**
   ```powershell
   npm ci --no-audit --fund=false
   npm run db:generate
   npx prisma migrate deploy
   ```
   > **Note on catch-up migrations:** `20261014000000_erp_core_modules_catchup` and `20261228000000_cheque_status_and_machine_index_catchup` are written idempotently (`IF NOT EXISTS` / `pg_constraint` checks), so `prisma migrate deploy` applies cleanly on existing databases without altering or deleting existing data.
5. **Rebuild and restart your local services** using your existing `start-dev-stack.ps1` or production deployment script.
