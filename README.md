# hitl-ai-commerce-core

A dual-layer, legal-first, Human-in-the-Loop (HITL) digital business portal on Cloudflare.

## Structure

```text
apps/
  public-portal/   Public storefront: deals comparison, services, legal disclosures
  admin-hq/        Private command dashboard: radar health, approvals, leads, ledger
workers/
  api-core/        Cloudflare Worker: API routes, Telegram webhook, cron triggers
core/              Shared types, compliance guardrails, circuit breaker, dead-letter queue
agents/            Modular agents 01 to 06
db/                Cloudflare D1 schema files
docs/              Blueprint and setup guide
```

## Status

See [implementation progress](docs/IMPLEMENTATION_PROGRESS.md) and [local operations](docs/ARCHITECTURE.md) for current capabilities and release gates.

## Start here

- Read `docs/MASTER_BLUEPRINT.md` for the architecture.
- Read `docs/SETUP_GUIDE.md` for setup steps.
- Copy `.env.example` to `.env` and fill in placeholders locally.
