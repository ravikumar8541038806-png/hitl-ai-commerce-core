# 06 Watchdog Radar

Checks `agents_health` heartbeats, finds stale or `RED` agents, counts `dead_letter_queue`, and formats the Telegram `/status` summary.

## Files

- `index.ts` — pure checks, summary builder, `/status` formatter, and `runWatchdogCheck(store, now)`.

## Rules

- An agent is stale when its last heartbeat is older than 15 minutes (`STALE_HEARTBEAT_MS`).
- `runWatchdogCheck()` records the Watchdog's own heartbeat, then marks stale agents `RED` with a reason. Agents that are already `RED` are not changed again.
- Overall status:
  - `UNKNOWN` when there are no agents.
  - `RED` when any agent is `RED`, has an `OPEN` circuit, or is stale.
  - `YELLOW` when any agent is `YELLOW`.
  - `GREEN` otherwise.
- The `/status` text lists only agents that need attention, plus the dead-letter queue count.

## Usage

```ts
const check = await runWatchdogCheck(store, new Date());
const text = formatHealthSummaryForTelegram(check, check.agents);
```

The Worker Telegram webhook uses `buildWatchdogSummary()` and `formatHealthSummaryForTelegram()` for `/status`.
The Cron Trigger in `workers/api-core/src/watchdog.ts` runs the 5-minute check against D1.
