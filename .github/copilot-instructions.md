# Copilot Instructions — Kardo (Warehouse OS)

Read and follow `AGENTS.md` at the repository root as the single source of truth for stack, setup, commands, architectural invariants, security hooks, and PR workflow.

Key reminders:
- Never violate the 7 golden rules documented in `AGENTS.md` and `AI_HANDOVER.md` (single inventory mutation service, `InventoryLog`, soft deletes, `prisma.$transaction`, append-only `CustomerLedger`, balanced vouchers).
- Respect `.githooks/guard.mjs` (never commit `.env`, secrets, dumps, archives, or binaries).
- Run `npm run typecheck`, `npm run test:api`, `npm run test:web`, and `npx prisma validate` for relevant changes.
