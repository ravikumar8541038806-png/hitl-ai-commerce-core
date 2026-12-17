# Master Blueprint

## 1. Vision

Build one legal-first, Human-in-the-Loop (HITL) digital business on Cloudflare.
The system has two layers:

- **Public Portal:** a storefront for deals and services.
- **Private Command HQ:** a protected panel for control and monitoring.

Telegram is the approval interface for the owner.

## 2. Core Principles

1. **Legal-first:** use legal sources and methods only.
2. **Official APIs only:** use official platform APIs and approved workflows.
3. **Original output:** write our own content. Do not copy other work.
4. **Privacy-safe:** do not collect or share personal data without a legal basis.
5. **HITL by default:** high-impact actions wait for owner approval.
6. **Fault isolation:** one broken module must not crash the system.

## 3. Architecture

```text
Telegram (owner approvals)
        |
        v
workers/api-core  <--  HTTP API  -->  apps/public-portal
        |          <--  HTTP API  -->  apps/admin-hq
        |
        +--> D1 (data: approvals, leads, orders, ledger, DLQ)
        +--> KV (cache, rate limits, circuit breaker state)
        +--> core (shared types, guardrails, breaker, DLQ helpers)
        +--> agents 01 to 06
```

### Components

| Part | Platform | Job |
| --- | --- | --- |
| `apps/public-portal` | Cloudflare Pages | Deals comparison, services, legal disclosures. |
| `apps/admin-hq` | Cloudflare Pages | Radar health, approval queue, leads, ledger. |
| `workers/api-core` | Cloudflare Workers | API routes, Telegram webhook, cron triggers. |
| `core` | Shared package | Types, compliance rules, circuit breaker, DLQ helpers. |
| `agents` | Modules in Worker | Agent tasks 01 to 06. |
| `db` | Cloudflare D1 | Schema and data. |

Secrets stay in Worker secrets and local `.dev.vars`.
Never put secrets in the Public Portal or in git.

## 4. HITL Flow

High-impact actions need explicit owner approval:

- External messages and replies.
- Quotes.
- Publishing content or deals.
- Payouts and money actions.

Flow:

1. An agent builds an action proposal.
2. `02_compliance_filter` checks it.
3. The system stores an approval request in D1 with status `pending`.
4. `api-core` sends a Telegram message to the owner.
5. The owner approves or declines.
6. The Telegram webhook records the decision.
7. The system runs the action only after approval, then writes to the ledger or audit log.
8. Declined items are logged and not executed.

Default answer is "no" until the owner approves.

## 5. Agent Wiring

Agents run in a chain. Each agent writes a result. A failure in one agent does not stop the others.

```text
01_scout --> 02_compliance_filter --> 03_content_drafter --> approval
                                 --> 04_deal_arbitrage --> approval
                                 --> 05_quote_drafter --> approval

06_watchdog_radar watches all agents (heartbeat, circuit breaker, DLQ).
```

| Agent | Input | Output | Needs approval |
| --- | --- | --- | --- |
| `01_scout` | Public and official sources | Leads and opportunities | No |
| `02_compliance_filter` | Scout output | Pass or block with reason | No |
| `03_content_drafter` | Passed items | Content drafts | Yes, before publish |
| `04_deal_arbitrage` | Passed items | Deal proposals | Yes, before publishing |
| `05_quote_drafter` | Passed leads | Quote drafts | Yes, before sending |
| `06_watchdog_radar` | Heartbeats and errors | Health report and alerts | No |

## 6. Fault Isolation

- **Heartbeat:** agents write a heartbeat. `06_watchdog_radar` checks it.
- **Circuit breaker:** a module that fails too often opens the breaker and pauses.
- **Dead-letter queue:** failed jobs go to the DLQ for safe retry.
- **Fallback and rotation:** switch to a safe fallback or the next source.
- **No cascade:** one broken module must not crash the system.

## 7. Earning Tracks

1. Price comparison, deals, and arbitrage.
2. Content and affiliate funnels on Instagram, Facebook, YouTube, and LinkedIn via official APIs.
3. B2B leads and quotations.
4. Service and custom order fulfillment.
5. Digital products and print-on-demand.

## 8. Repository Layout

```text
apps/public-portal/     Public storefront
apps/admin-hq/          Private command dashboard
workers/api-core/       Worker backend
core/                   Shared code
agents/                 01 to 06 agent modules
db/                     D1 schema
docs/                   Blueprint and setup guide
```

## 9. Current Status

Scaffold only: folders, starter config, and docs.
No feature logic yet.
