# کاردو = Warehouse OS

Alias: کاردو / Kardo / kardo → this monorepo. **Not WordPress.**
Deploy/host: Node + PostgreSQL (VPS / PaaS). Never WordPress shared hosting.

## Repository Map (NPM Workspaces)

- `apps/api` — NestJS backend API (default port `:3000`), Prisma ORM (`apps/api/prisma/schema.prisma`)
- `apps/web` — Next.js App Router admin panel, POS & Kardo Studio (default port `:3001`)
- `apps/desktop` — Tauri v2 desktop app
- `apps/android` — Kotlin operator / workshop tablet app
- `apps/site` — public site
- `packages/wood-engine` — shared wood/CNC/cabinet geometry & manufacturing engine (`@warehouse-os/wood-engine`)
- `packages/studio-agent-core` — shared studio AI agent runtime (`@warehouse-os/studio-agent-core`)
- `packages/kardo-studio-mcp` — MCP server for connecting any AI agent to Kardo Studio (`docs/studio-agent/`)
- `packages/shared-types` — shared TypeScript types
- `.agents/skills/` — reusable domain & UI agent skills
- `.githooks/` — secret, artifact, and size guard (`pre-commit` and `pre-push`)

## Cross-Platform Setup (New Clone / Cloud Agent / Codespaces)

```bash
git config core.hooksPath .githooks
npm ci --no-audit --fund=false
npm run db:generate
```

Environment templates (never commit real `.env` files):
- Root: `.env.example` → `.env`
- API: `apps/api/.env.example` → `apps/api/.env`

Generate a unique `JWT_SECRET` for any real environment:
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

## Common Commands

```bash
# Development
npm run dev:api          # NestJS API on :3000
npm run dev:web          # Next.js web on :3001

# Database
npm run db:generate      # Prisma client generation
npx prisma validate      # Validate Prisma schema
npm run db:migrate       # Create/apply migration (dev)

# Verification & CI checks (matches .github/workflows/ci.yml)
npm run typecheck        # Builds wood-engine + studio-agent-core, then typechecks all TS workspaces
npm run test:wood-engine
npm run test:studio-agent-core
npm run test:api -- --testPathIgnorePatterns=realdb   # Jest unit tests (no DB required)
npm run test:web         # Vitest unit tests (jsdom)
npm run build            # Full workspace build
```

## Core Architectural Rules (Do Not Violate)

See [AI_HANDOVER.md](AI_HANDOVER.md) and [ARCHITECTURE.md](ARCHITECTURE.md) for full details:

1. **Single inventory mutation point:** Only `InventoryOperationService` may change stock quantities.
2. **Ledger every movement:** Every stock change must create an `InventoryLog` entry.
3. **Catalog ≠ Stock:** `Product` has no `quantity` field; stock lives in `Inventory` keyed by `(productId, locationId)`.
4. **Media outside DB:** Uploaded files live in storage; DB stores metadata/path in `Asset`.
5. **Soft delete:** Never hard-delete core records (`deletedAt` or `isActive`).
6. **Atomic transactions:** Financial and stock mutations must run inside `prisma.$transaction` (with `idempotencyKey` where applicable).
7. **Schema & changelog discipline:** Schema changes require a Prisma migration; feature/schema changes update `CHANGELOG.md`.
8. **Double-entry accounting:** `CustomerLedger` is append-only (fix via reversal rows only). Vouchers must balance (`SUM(lines.amount) === 0`). Keep cheque `financeCharge` separate from product margin.

## Design Studio CAD workflow

- Before each change, inspect current capabilities, tests and uncommitted work. Trace the command from the Studio components and stores to `packages/wood-engine`, persistence and output. Reuse the existing geometry engine, actions and components. Keep working user edits intact.
- Before starting a new Studio feature, attempt the complete from-scratch Cafe Bar scenario in [.agents/skills/cad-quality-assurance/SKILL.md](.agents/skills/cad-quality-assurance/SKILL.md). Record the first failure and any blocked steps. Fix blockers and rerun the scenario. A preset alone does not qualify.
- Use the project skills under `.agents/skills` as appropriate. `cad-workspace-ux` covers panels and commands, `cad-geometry-engine` covers profiles and solids, `parametric-modeling` covers rebuilds, `smart-assembly` covers face relations, `woodworking-engineering` covers fabrication and `cad-performance` covers responsiveness.
- Every visible command needs real behavior. Hide unsupported actions or disable them with a reason. Run and inspect every Studio UI change in a browser with Playwright. Capture comparable before/after screenshots and check keyboard, pointer and RTL layout. Keep sensitive data and generated artifacts out of Git.
- For geometry changes, add numeric and geometric assertions on dimensions, contours, placement, depth and relevant outputs. Check rejected operations leave the draft unchanged. Exercise Undo and Redo in the active document, save and reopen the project, and compare the resulting model and manufacturing data.
- Report observed behavior, test results and missing coverage. Distinguish component fixtures, authenticated workflows and workshop verification. Build and typecheck alone never establish CAD acceptance.

## Security & Git Workflow

- `.githooks/guard.mjs` blocks `.env`, keys, token files, archives/binaries (`.zip`, `.exe`, `.apk`, `.dump`, etc.), files > 5 MB, JWTs, GitHub tokens, private keys, and Postgres URLs with literal passwords.
- Never bypass hooks with `--no-verify` unless the user explicitly approves and documents why.
- Never commit secrets, database dumps, `storage/`, `storage-private/`, or build outputs.
- Work on a branch and open a Pull Request to `main` so GitHub Actions CI runs `typecheck`, `test`, and `build` before merge.
- Keep `AGENTS.md` as the single source of truth; `CLAUDE.md`, `GEMINI.md`, and `.github/copilot-instructions.md` point here.

## Local Windows Dev Machine (Owner Only — Optional)

Ignore these paths on Linux/macOS/cloud sandboxes:
| Role | Path |
|------|------|
| Source | `C:\warehouse-os` |
| Production | `C:\WarehouseOS` |
| Update kit | `C:\Users\K\Desktop\kardo-update-v2` |
| Start stack | `C:\warehouse-os\start-dev-stack.ps1` |
