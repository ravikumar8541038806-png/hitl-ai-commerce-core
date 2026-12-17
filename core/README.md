# Core

Shared code for all apps, workers, and agents. No external dependencies.

## Files

- `types.ts` — shared TypeScript interfaces that match the D1 schema, plus `createId()`.
- `compliance_guard.ts` — rule-based filter for outgoing drafts:
  - required affiliate disclosure for deals and drafts with an affiliate link,
  - blocked spammy phrases,
  - required privacy and terms flags for public-facing drafts.
- `circuit_breaker.ts` — circuit breaker:
  - opens the circuit after 3 consecutive failures,
  - routes failed tasks to `dead_letter_queue` when the circuit is open,
  - provides `CircuitBreaker` with storage ports for D1.
