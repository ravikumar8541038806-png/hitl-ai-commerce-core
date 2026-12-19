# API Core Worker

Cloudflare Worker backend for hitl-ai-commerce-core.

## Endpoints

| Method | Path | Auth | Job |
| --- | --- | --- | --- |
| GET | `/` | Public | API info JSON with the main routes. |
| GET | `/api/health` | Public | Liveness only. Use authenticated GET /api/hq/health for details. |
| GET | `/api/deals` | Public | Published deals (`is_published = 1`). Optional `?category=`. |
| POST | `/api/orders` | Public | Validates an order inquiry, inserts into `orders_leads`, creates a `PENDING` `QUOTE` item in `approval_queue`, records versioned consent. No automated customer message. |
| GET | `/api/hq/approvals` | Admin | Lists approvals. Default `?status=PENDING`; also `APPROVED`, `REJECTED`, `ALL`. Optional `?limit=50` (1 to 200). |
| POST | `/api/hq/approvals/:id/decide` | Admin | Body `{ "decision": "APPROVE" }` or `{ "decision": "REJECT" }`. Only `PENDING` items can change. |
| GET | `/api/hq/orders` | Admin | Lists orders and leads. Optional `?limit=100` (1 to 200). |
| GET | `/api/hq/dead-letters` | Admin | Lists failed tasks in `dead_letter_queue`. Optional `?limit=100`. |
| GET | `/api/hq/ledger` | Admin | Lists recent ledger entries and totals per stream and currency. Optional `?limit=100`. |
| POST | `/api/hq/ledger` | Admin | Logs one entry. Body `{ "stream", "amount", "currency"?, "notes"? }`. Positive amount = money in, negative = payout out. |
| POST | `/api/hq/agents/:id/reset` | Admin | Closes the circuit, sets the agent `GREEN`, and resets `error_count` to 0. |
| POST | `/api/hq/agents/:id/pause` | Admin | Opens the circuit and sets the agent `RED`. Tasks stop until reset. |
| POST | `/api/hq/agents/deal-arbitrage/run` | Admin | Runs `04_deal_arbitrage` against `DEAL_FEED_URL` when configured. Queues deals in `approval_queue` and sends Telegram approval cards. |
| POST | `/api/webhooks/telegram` | Telegram | Bot commands and inline button callbacks. |

Admin auth: send the secret in the `X-Admin-Secret` header (or `Authorization: Bearer <secret>`).

## Deal feed

`DEAL_FEED_URL` is an optional Worker variable (`[vars]` in `wrangler.toml`).
- Set it to a public/legal JSON price feed URL (`http` or `https`) to use a live feed.
- Empty disables ingestion. Only the offline simulation reads sample data.
- A live feed that cannot be fetched or is not valid JSON returns HTTP `502`.

The D1 + Telegram adapter for the agent is in `src/adapters/deal-arbitrage.ts`.

## Telegram bot

Only the enabled private owner chat with matching owner identity and verified webhook secret is accepted. See [operations](../../docs/ARCHITECTURE.md).

Commands:
- `/status` — overall and per-agent health.
- `/vault` — shows which secrets are set. Values are never shown.
- `/kill <agent>` — opens the agent circuit and marks it `RED`.
- `/fix <agent>` — closes the circuit and resets the agent to `GREEN`.

Inline buttons on approval cards:
- `approve:<id>` — approves a `PENDING` item.
- `reject:<id>` — rejects a `PENDING` item.

## Cron: Watchdog Radar

The Cron Trigger runs every 5 minutes (`*/5 * * * *`).
- Scheduled watchdog gaps over 15 minutes are reported. Manual agents have no heartbeat deadline.
- One Telegram alert goes out for agents that newly became stale.
- The Watchdog records its own heartbeat as `06_watchdog_radar`.

## Order input

`POST /api/orders` accepts this JSON:

```json
{
  "consent": true,
  "consent_version": "inquiry-v1",
  "customer_name": "Synthetic inquiry",
  "contact": "jane@example.com",
  "service_type": "Logo design",
  "request_details": "Short description of the request."
}
```

Limits: `customer_name` 120 chars, `contact` 200, `service_type` 100, `request_details` 4000.
`quote_amount`, `supplier_cost`, and `status` are set by the system, not by the caller.

## Files

- `wrangler.toml` — Worker name, D1 binding `DB`, Cron Trigger.
- `src/index.ts` — routing and `scheduled` handler.
- `src/env.ts` — `Env` bindings (`DB`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `ADMIN_AUTH_SECRET`).
- `src/http.ts` — JSON helpers, CORS, body parsing, admin auth.
- `src/db.ts` — D1 queries.
- `src/telegram.ts` — Telegram helpers, including `sendTelegramApprovalCard()`.
- `src/watchdog.ts` — Watchdog Radar.
- `src/handlers/` — health, deals, orders, approvals, Telegram webhook.

## Setup and release

See [local operations](../../docs/ARCHITECTURE.md) and [release gates](../../docs/RELEASE_CHECKLIST.md).
