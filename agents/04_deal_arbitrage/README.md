# 04 Deal Arbitrage

Finds deals where `cheapest_price` is at least 15% below `avg_price`, builds a compliant `DEAL` draft, queues it for owner approval, and sends a Telegram approval card.

## Files

- `index.ts` — agent logic and storage ports.
- `sample-feed.json` — sample public/legal JSON price feed for local tests.

## Flow

1. `normalizePriceFeed(raw)` validates the feed. Bad items are skipped and listed in `rejected`.
2. `findDealCandidates(items)` keeps items with a saving of 15% or more and sorts them by saving.
3. `buildDealDraft(candidate)` attaches the required affiliate disclosure from `core/compliance_guard.ts`.
4. `toApprovalQueueItem(draft)` runs the compliance guard. Passing drafts become `PENDING`; blocked drafts are stored as `REJECTED` and are not sent.
5. The row is inserted into `approval_queue`, then the Telegram approval card is sent.
6. Each candidate runs inside `CircuitBreaker.execute()`. Failures are recorded in `agents_health`; when the circuit opens, the task goes to `dead_letter_queue`.

## Feed format

```json
{
  "source": "Approved Partner Feed",
  "generated_at": "2026-12-17T00:00:00.000Z",
  "currency": "USD",
  "items": [
    {
      "product_name": "Product name",
      "category": "Audio",
      "cheapest_price": 149.99,
      "avg_price": 199.99,
      "affiliate_url": "https://example.com/deal",
      "source_name": "Official Partner Store"
    }
  ]
}
```

`affiliate_url` must be an `http(s)` URL when present. Prices are in USD.

## Usage

```ts
const agent = new DealArbitrageAgent({
  health,        // AgentHealthStore (D1 in the Worker)
  deadLetters,   // DeadLetterStore (D1 in the Worker)
  approvals,     // ApprovalQueueStore (D1 in the Worker)
  notifier,      // TelegramApprovalNotifier (sendTelegramApprovalCard in the Worker)
});

const result = await agent.run(feedJson);
```

No network calls happen inside the agent. The caller connects the stores and the Telegram notifier.

## Worker wiring

`workers/api-core/src/adapters/deal-arbitrage.ts` connects the ports to D1 and Telegram. Trigger a manual run with `POST /api/hq/agents/deal-arbitrage/run` (needs `ADMIN_AUTH_SECRET`) or the **Run deal scan** button in Admin HQ. The feed comes from the `DEAL_FEED_URL` Worker variable, or `sample-feed.json` when it is empty.
