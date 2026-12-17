# Database

Cloudflare D1 schema in `schema.sql` (SQLite compatible).

## Tables

- `agents_health` — agent status, heartbeat, error count, circuit state.
- `approval_queue` — HITL requests: POST, DEAL, QUOTE, REPLY, PAYOUT.
- `deals` — price comparison rows with disclosure text and publish flag.
- `orders_leads` — service requests, B2B leads, and quotes.
- `dead_letter_queue` — failed tasks for safe retry.
- `revenue_ledger` — income by stream: AFFILIATE, CONTENT, B2B, POD, ARBITRAGE.

All timestamps are ISO-8601 UTC strings.

## Apply

```bash
wrangler d1 execute <database_name> --file=db/schema.sql
```
