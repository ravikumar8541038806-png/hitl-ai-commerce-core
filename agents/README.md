# Agents

Modular agents. Each folder holds one agent.

| Agent | Role | Status |
| --- | --- | --- |
| `01_scout` | Finds legal leads and opportunities from public or official sources. | Placeholder |
| `02_compliance_filter` | Checks every item against legal, privacy, and copyright rules. | Placeholder |
| `03_content_drafter` | Drafts content for review. Never publishes without approval. | Placeholder |
| `04_deal_arbitrage` | Finds deals at least 15% below average, runs the compliance guard, queues them for approval, and sends a Telegram card. | Implemented |
| `05_quote_drafter` | Drafts B2B quotes and replies for approval. | Placeholder |
| `06_watchdog_radar` | Checks heartbeats, finds stale or RED agents, counts the DLQ, and formats the Telegram `/status` summary. | Implemented |

Run the local dry run from the repository root:

```bash
npm run test:dry-run
```

It simulates deal discovery, the compliance check, an approval queue entry, a fake Telegram card, and a Watchdog Radar check. It makes no network calls.
