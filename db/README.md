# Database

Cloudflare D1 schema in `schema.sql` (SQLite compatible).

## Tables

- `agents_health` — agent status, heartbeat, error count, circuit state.
- `approval_queue` — HITL requests: POST, DEAL, QUOTE, REPLY, PAYOUT.
- `deals` — price comparison rows with disclosure text and publish flag.
- `orders_leads` — service requests, B2B leads, and quotes.
- `dead_letter_queue` — failed tasks for safe retry.
- `revenue_ledger` — income by stream: AFFILIATE, CONTENT, B2B, POD, ARBITRAGE.

## Versioned upgrade

Use db/schema.sql as the original six-table baseline. Apply the numbered SQL files in migrations in ascending order exactly once. They add immutable review targets, receipts, consent, webhook audit, throttling, runs, tasks, observations, commissions, revisions, service records and experiments. Timestamps use UTC with Unix seconds for scheduling and freshness.

Run npm run test:safety from the root on Node 24 for disposable local D1 and SQLite checks. See [recovery](../docs/ARCHITECTURE.md) before changing persistent data. No remote migration is authorized.
