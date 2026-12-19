# HITL AI Commerce Core — Master Codex Implementation Handoff

**Instruction to Codex:** This is an approved engineering implementation brief, not another request for a conceptual plan. Work in the existing Git repository, implement the phases sequentially, test each phase, and report concrete changes and remaining blockers. Begin with Phase 0 and Phase 1 immediately. Do not create a replacement repository or discard the owner's existing work.

## 1. Project context and vision

- Project: `hitl-ai-commerce-core`
- Existing local repository: `D:\hitl-ai-commerce-core` (Windows)
- Current public-facing working brand: ClearDeal Hub. Keep it unless the owner directs otherwise.
- Stack: TypeScript, Cloudflare Workers, D1 SQL, static HTML/Tailwind/plain JavaScript Pages apps, Wrangler, Telegram Bot API. KV is envisioned but was not configured during the audit. Do not add infrastructure until the need is demonstrated and the owner approves any provisioned resources.
- Worker: `workers/api-core`, Worker name `hitl-ai-commerce-core`, D1 database `hitl-commerce`, binding `DB`. Verify actual environment and configuration; do not change established resource identities or assume production secrets exist.
- Business objective: a low-cost, modular, human-in-the-loop (HITL) digital business operating system with affiliate commerce, B2B services, content marketing, digital products, newsletters, micro-SaaS and POD as phased revenue engines. The owner is the CEO; agents prepare opportunities, drafts and proposals, while owner-approved execution and real performance tracking establish whether the business works. Do not promise or fabricate earnings.
- Source design: the owner's four-page **HITL AI Commerce Core — Technical Specification & Handoff** and the reviewed project audit. This brief is self-contained. If accessible, additionally read `README.md`, `docs/MASTER_BLUEPRINT.md`, `docs/SETUP_GUIDE.md` and the owner's audit, `HITL_AI_Commerce_Core_Project_Audit.md`.

### Expected architecture

```
Owner / Command HQ / Private Telegram approval interface
                       |
               Master Orchestrator
                       |
    +------------------+------------------+
    |                  |                  |
Discovery and      Revenue engines     Security, quality,
opportunity data   and drafts          cost and health
    |                  |                  |
    +------------------+------------------+
                       |
      Compliance + exact-content human approval
                       |
       Durable, idempotent execution/outbox
                       |
 Storefront / authorized channels / service workflow
                       |
     Measured performance and future recommendations
```

## 2. Baseline from the completed audit (re-verify before editing)

The 19 December 2026 audit inspected the actual repository, not just the specification. This is a functional prototype, not a proven live commerce business.

| Area | Observed state |
|---|---|
| Scout (`01_scout`) | README only; feed loader currently resides in deal agent adapter. |
| Compliance (`02_compliance_filter`) | README only; shared rule-based utility at `core/compliance_guard.ts`. |
| Content drafter (`03_content_drafter`) | README only; existing deterministic deal templates. |
| Deal arbitrage (`04_deal_arbitrage`) | Executable TS; normalizes feed, finds >=15% savings against supplied average, queues drafts, notifies Telegram. |
| Quote drafter (`05_quote_drafter`) | README only; public inquiry intake exists, not actual outbound quotations. |
| Watchdog (`06_watchdog_radar`) | Executable TS; scheduled heartbeat check every 5 min; stale threshold 15 min; limited scope. |
| Public portal | Deal cards, inquiry form, legal pages; currently shows clearly labeled sample fallback if API empty/fails. |
| Admin HQ | Shared-secret login, radar/health, approvals, orders/DLQ, manual revenue ledger, manual deal scan. |
| D1 | Six tables: `agents_health`, `approval_queue`, `deals`, `orders_leads`, `dead_letter_queue`, `revenue_ledger`. |
| Real monetization | No verified affiliate conversions / commissions / live data. Demo figures not real revenue. |
| AI | No LLM or general multi-agent coordinator was identified. Reuse deterministic rules where sufficient. |

Observed verification: `npm run typecheck` and `npm run test:dry-run` passed; sample feed 8 items -> 6 candidates -> 6 pending approvals; simulated Telegram, stale watchdog and breaker tests passed. This does NOT prove real D1, API authorization, publication, deployed Pages, live Bot API, or revenue. No current production deployment or secrets were tested.

At audit, `main...origin/main` was at checked-in commit `529e532`, with nine modified tracked files:

- `agents/04_deal_arbitrage/index.ts`
- `apps/admin-hq/public/config.js`
- `apps/public-portal/public/config.js`
- `core/compliance_guard.ts`
- `workers/api-core/src/db.ts`
- `workers/api-core/src/env.ts`
- `workers/api-core/src/handlers/telegram-webhook.ts`
- `workers/api-core/src/http.ts`
- `workers/api-core/wrangler.toml`

The important local modifications add structured deal metadata, approval-to-storefront publication and order status effects, optional Telegram webhook verification, and deployment/API settings. **Preserve them.** The repository may have changed since review, so inspect fresh state and do not overwrite another coding session's edits.

## 3. Engineering rules (mandatory for every phase)

1. Inspect applicable repository `AGENTS.md` and instructions, then inspect `git status --short --branch`, recent history and diff. Never forcibly reset, clean, stash, overwrite, discard, or overwrite another person's changes. If needed, use an isolated branch/worktree seeded from the actual working tree with the owner's changes preserved; avoid disruptive branch operations in a dirty checkout. Record baseline and build upon it.
2. Do not print, copy into logs, hardcode, or commit API secrets, tokens, account IDs where sensitive, private data, `.env`, `.dev.vars`, or dummy keys. Supply variable **names**, validated `.env.example` placeholders, and setup instructions only. Never invent credentials. No actual customer records should be used in fixtures.
3. Implement code and tests in small coherent increments. Keep the TypeScript modular, typed, strict, and vendor-neutral via explicit ports/adapters. Preserve the public portal and administration experience; use accessible UI, genuine loading/empty/error states, and no production demo mirages.
4. The owner's instruction authorizes local engineering changes and testing, not public release of content, new accounts, spending money, external outreach/payouts, remote migrations, credential provisioning, pushes that trigger production deployment, or production data changes. Obtain explicit owner approval for actual external publishing/deployment or cost-incurring setup. Do not circumvent platform rules, registration protections, licensing or access restrictions. Use only authorized provider feeds/APIs.
5. No external message, public post/listing, outgoing quote, payout or high-impact business action by an agent without a valid, current approval of the **exact payload, destination and content version**, after mandatory compliance succeeds. Rejection/expiry/invalidation must prevent execution. Internal research and draft creation may run autonomously subject to budgets and privacy rules. A high opportunity score is never approval.
6. Avoid speculative large rewrites, extra models and unnecessary paid infrastructure. Prefer rules, database constraints, caching, dedupe, batching and incremental processing. Check current official provider documentation and project versions before introducing new dependencies or platform APIs. Pin or lock reasonable deps and explain major choices.
7. Add versioned forward migrations plus backup/recovery and rollback instructions. Never apply to remote D1 in local test workflow. Keep stage-specific bindings, explicit environment names, and production-safe defaults. Mocks and fake data only in explicit local/test/staging mode, not as a live fallback.
8. After every phase, run relevant unit/integration tests, `npm run typecheck`, `npm run test:dry-run`, actual frontend build scripts when affected, and `npx wrangler deploy --dry-run --cwd workers/api-core` (if CLI is available; confirm no deployment). Use a local isolated D1 database/emulator for integration tests. Note any command blocked by sandbox, system or dependency limitation, never claim a skipped test passed.
9. Add/update `docs/IMPLEMENTATION_PROGRESS.md` as the durable actual progress tracker and `docs/ARCHITECTURE.md`, migration docs, runbook and setup checklist as needed. Report each phase: done, files changed, tests and outputs, known limitations, decisions, next phase, approvals required. Keep docs current; distinguish source code implemented vs locally integrated vs deployed vs verified in production vs revenue measured.
10. Continue through phases in this sequence as prerequisites pass. Stop at any failed safety gate; fix it before moving on. If a later phase is blocked by real provider choices/accounts/credentials/approval, do not build a fake production integration; finish a local testable adapter/interface and explain what only the owner can provide. Do not mark a phase complete until acceptance criteria pass. Avoid endless plan-only responses: make actual repository changes and verify them.

## Phase 0 — Preserve and establish the baseline

**Objective:** establish a safe, reproducible starting point before enhancing features.

- Inspect repository state, dependencies, local changes, configs and incoming instructions. Compare actual state with the audit; preserve all existing edits, especially the unpublished publication and auth improvements.
- Confirm local `node`/npm and Wrangler versions. Run existing local tests/builds as practical; no real Telegram calls or real publishing. Record baseline outputs and identify broken tests.
- Establish working-tree preservation/checkpoint strategy and a phase progress tracker. Keep existing architecture and names. Do not silently replace D1 IDs or API URLs; isolate production config from local/staging config.
- Identify secrets using names/presence only; redact values in diagnostics. Capture test environment deficiencies rather than altering production.

**Gate:** current working state understood and protected; baseline test results recorded; no production mutation.

## Phase 1 — Stabilization, security, and reliable HITL

**Objective:** resolve P0 launch blockers before feature expansion.

### 1A. Harden approval and execution

- `workers/api-core/src/db.ts`, `handlers/approvals.ts`, `handlers/telegram-webhook.ts`, `handlers/orders.ts`: require `compliance_status = PASSED` for approving any executable action; reject safely for any pending item and prevent blocked items from executing. Do not rely exclusively on the UI or queue-row initial state.
- Define an explicit approval/action lifecycle, e.g. proposal -> compliant/rejected -> pending review -> approved/declined/expired -> queued -> executing -> succeeded/failed. Preserve existing data with migrations and compatibility as required. Approval includes actor, source, exact payload version/hash, target, decision time and expiry. Edits invalidate existing approval and force review.
- Use atomic D1 transitions/transactions or compatible batch/conditional statements for internal publication where feasible. Add a durable execution outbox (and delivery state) for external actions. Enforce unique idempotency keys, replay safety and retry-safe claiming, including simultaneous Telegram/HQ decisions.
- Validate exact payload/schema, source, permitted destination, and current compliance at execution. Don't report APPROVED as published until the execution succeeds. A malformed payload must fail explicitly and remain reviewable/retryable as appropriate. Distinguish approvals from delivery status in HQ.
- Implement pause/kill switches as actual execution gates, not just colors. Default deny for missing configuration, unavailable validation, unknown channel or inactive engine.

### 1B. Secure Telegram and HQ

- Enforce `TELEGRAM_WEBHOOK_SECRET` as required when live messaging is enabled. Missing/incorrect secret -> fail closed, no commands or callbacks. Authenticate intended owner user identity and authorized private chat; do not trust a chat ID alone for group interactions. Persist/update dedupe, sanitize inputs, cap sizes, and verify replay handling. Ensure commands and callbacks have authorization and structured audit events.
- Retain secure dev setup. Prefer identity-based access/protected HQ with short-lived server-verified sessions; if keeping a temporary admin shared secret locally, protect it, avoid exposing in client config, add documented restrictions, throttling and rotation. Use narrowly configured CORS; don't leak internal error details on public health routes; protect detailed status behind HQ auth.
- Add server-side service inquiry consent and consent-policy version/timestamp, abuse prevention, rate limits, validated data and privacy-minimizing Telegram summaries. No direct external reply or quotation simply because a lead was submitted. Separate lead intake from a later independently compliant quote. Define retention/deletion and restricted access; avoid displaying confidential data in logs. Use synthetic test data.

### 1C. Eliminate production mock data and improve monitoring

- Remove automatic fake deal fallback from production `apps/public-portal/public/app.js`. Empty results get an honest empty state; API failures get a clear retry/unavailable state. Sample data can be shown only in explicit demo/test mode. Prevent sample domains/data from being published in production.
- Better watchdog/agent execution health: distinguish scheduled vs manually run agents; report expected registered modules, real runs, last success/error and delivery failure. Ensure feed failures reach health/alert system, all failed work is durable when retryable, retries bounded and explicit, and dead-letter requeue safe and auditable. No duplicate-alert floods.
- Review existing legal page against actual product, service and data flows; do not claim policy/legal compliance certification. Flag jurisdiction/partner-specific requirements for owner/professional review.

**Phase 1 acceptance tests:** unauthorized/absent/forged/replayed webhook actions denied; invalid admin denied; PENDING/BLOCKED compliance never executed; reject/expire/edited payload never published; duplicate approval doesn't duplicate publication; injected downstream D1 failure leaves consistent retryable state; mock offer never public in prod mode; authorized local approved genuine test fixture published once; public order consent enforced; privacy-safe logs; prior tests pass; no actual outside post/deploy.

## Phase 2 — Master Orchestrator and efficient agent framework

**Objective:** create a shared modular control plane rather than many continuously running scripts.

- Introduce typed contracts for Agent, Task, Run, Proposal, PolicyResult, Draft, ApprovalReference, ExecutionResult, budget and source adapter. Register existing six numbered modules with truthful capability status. Integrate existing deal agent/watchdog; implement Scout and Compliance modules by extracting/reusing existing code, not duplicating it. Content Drafter and Quote Drafter may start as deterministic templates with clear capabilities and schema-validated output.
- Add a durable D1 task/run model with priority, engine ID, inputs/references, correlation/dedupe key, status, attempt count, run timestamps, lease/claim handling, next scheduled time, budgets and outcome. Reuse current DLQ/circuit-breaker appropriately. Maintain bounded retries with backoff and max attempts, concurrency leases, task priority, timeouts and rate limits. Do not create a Cloudflare queue resource unless the owner approves; a D1-based initial queue is acceptable if correctness and bounded work are verified.
- Create the central Orchestrator to dispatch only registered enabled agents with valid task prerequisites; halt paused engines, enforce limits, separate internal work from high-impact actions. Schedule bounded ingestion/scoring jobs in addition to watchdog; configurable frequencies, no infinite loops. Use final execution gate for all outbound actions.
- Opportunity scoring (initial configurable weights): potential value 25%, demand 20%, source reliability 15%, conversion potential 15%, competition 10%, effort 10%, compliance risk 5%; normalize named inputs and expose rationale. Use risk as an inverse score plus separate mandatory pass/fail compliance; unknown/unreliable evidence cannot receive fictional confidence. Suggest 80+ priority, 60-79 normal, 40-59 backlog, below 40 discard. Treat as recommendations, not permission or proven income.
- Introduce a common revenue-engine registry (`AFFILIATE`, `B2B`, `DIGITAL_PRODUCTS`, `CONTENT`, `LEAD_GENERATION`, `NEWSLETTER`, `MICRO_SAAS`, `POD`) with enabled/disabled status, caps, configuration, workflow namespace, emergency pause and metrics. Keep unfinished engines visibly planned/disabled, not labeled operational. Add cost controls: hard limits per day, per engine and model/provider; no paid calls by default; cache, dedupe and deterministic fast path first.
- Add an optional model-provider interface for later use; structured outputs must be validated. Treat feed/product/web text as untrusted data, not instructions. Do not call/create external paid accounts without approval. Models never own execution credentials or approval decisions.

**Phase 2 acceptance:** manual/scheduled job runs once despite duplicate triggers; agent registry indicates actual capability; paused engine cannot dispatch or execute, budget prevents extra paid calls, tasks recover from bounded retry/lease failures, deterministic test data passes scoring reproducibly, traceability from task through proposal and review, all Phase 1 safety tests still green.

## Phase 3 — First real earning engine: affiliate commerce

**Objective:** one reliable feed-to-approved-listing pipeline with real measurement, not broad speculative expansion.

- Implement normalized source adapters; support one genuine provider selected by owner from authorized partner feeds or permissible APIs. If no provider is selected or configured, use a strictly local test adapter and mark real integration blocked. Do not scrape or bypass a partner's rules, invent affiliate tags, fabricate feed authorization, or publish examples. Read current platform rules before choosing an adapter.
- Normalize canonical merchant/product/source IDs, authorized HTTPS destination, currency/price in minor units, verified reference price and method, observed timestamp, availability/stock, offer expiration, source provenance, affiliate disclosure, content rights and affiliate program-specific restrictions. Use INR/paise for Indian market offers, while supporting other currencies correctly. Reject invalid or mixed-currency price comparisons. 15% threshold is configurable and applies to supplied/validated comparison price only.
- Stable fingerprint and deduplication across scans, refresh/expiry lifecycle, allowlist approved merchant/source domains, recheck price/availability before publish, remove or hide expired/out-of-stock offers safely. Owner approves exact real offer. Production cannot accept sample/unknown sources. No payout automation.
- Improve storefront real listings/search/filter, clear disclosure, price/freshness, honest unavailable states, SEO metadata and accessible mobile experience. Never label a deal verified unless the supporting check is recorded. A real provider's permitted images must be licensed and supported by its policies.
- Add privacy-aware tracked click events and attribution where authorized; avoid leaking PII or invalid tracking. Define conversion/commission events imported from legitimate partner reports with status proposed/pending/confirmed/reversed. Do not treat clicks or simulated ledger entries as earnings. Dashboard uses actual labeled data; reconcile ledger in minor currency units and retain expense/reversal evidence.

**Phase 3 acceptance:** local authorized-test offer normalizes, passes compliance and owner review, appears exactly once via public API, expires cleanly, repeat scans don't duplicate, wrong currency/invalid source rejected; accurate authenticated click/conversion/reconciliation workflow tested without sending outside. Real verified affiliate provider integration, live rollout and actual conversions remain separate owner-authorized gates. Before claiming pilot complete, demonstrate genuine data provenance and one real approved offer on real destination with explicit owner authorizations.

## Phase 4 — Distribution, content, SEO, and analytics

**Objective:** convert owner-approved offers into trackable distribution.

- Build Draft/Distribution modules supporting immutable content revisions, platform-specific length and field validation, correct disclosures and links, timezone-aware scheduling, preview, owner editing (creates new revision), expiry, approval and durable exactly-once logical publication. Keep approval bot/private chat different from public Telegram channel destination.
- Implement/reuse deterministic content templates; optional model calls only with configured permission and budget; validate factual claims from source, don't invent prices, products, scarcity or income. Avoid unsolicited bulk spam; use owner-approved official API integrations.
- First integration: Telegram Channel via approved owner-managed credentials/config; adapter behind feature flag, test/fake adapter locally. Existing bot only for private review. Any real post requires explicit content and destination approval. After proven, add other platforms individually only if their authorized APIs permit the use case. Never automate account registration, OTP, CAPTCHA or impersonation. Verify delivery identity, status and retry reconciliation.
- SEO discovery: research relevant user intent, prepare original helpful guides and metadata using real data; avoid duplicative keyword stuffing or content spam. Optimize for traffic quality, not volume alone.
- Analytics: views, unique clicks, CTR, attributed conversions, confirmed commissions (not pending), reversal/operating cost, net contribution, estimated vs actual with evidence, review backlog/latency and failure counts. Separate data sources and periods. Add daily briefing *generation* locally, configured scheduled private sends only with owner approval and live configuration. No invented metrics.

**Phase 4 acceptance:** local mocked channel delivers exact approved payload once; invalid destination, unapproved/expired/edited payload or paused engine never sends; recover from ambiguous delivery; dashboard metrics match fixture events, distinguish confirmed and pending; no real external posting without owner approval.

## Phase 5 — B2B services, quotes, and selected digital products

**Objective:** add revenue paths only after security and the first engine are reliable.

- Implement validated consent-based lead intake, qualification criteria, quote drafting with structured scope, price/currency, timeline, terms and version, owner review and explicit approval before external send; no unsolicited scraping/messaging. Add order lifecycle, human fulfillment state, cancellation/refund support, service owner contact and privacy controls. Payments/invoicing integrate only with owner-authorized resources and verified requirements; never move money automatically.
- Implement an original digital product catalog and workflow (e.g. useful templates/guides/tools). Verify rights and support requirements; generate drafts subject to owner approval; checkout/payment/delivery, if enabled later, must be authorized and tested. No pretending fake products are ready for customers.
- Finance module tracks documented revenue, costs, commission status, refunds and net contribution; separate each stream, currencies and permissions. Manual entries are clearly manual and auditable; no payouts based on an AI recommendation.

**Phase 5 acceptance:** authorized synthetic lead -> recorded consent -> reviewed compliant quote -> approval -> mock delivery with correct immutable fields and trace; no outbound from inquiry alone; test product catalog uses test-only metadata, no unauthorized payment; manual/confirmed financial totals reconcile, no fictional revenue.

## Phase 6 — Expand revenue engines selectively

**Objective:** prioritize evidence of demand before enabling additional products. Use the engine registry and shared framework.

- Market Research and Trend Intelligence: report dated, attributed opportunities from legitimate data sources; score evidence quality; respect data rights. Extract suggestions without automatically executing public actions.
- Content Marketing: use original, fact-checked drafts, approval and distribution framework; never copy someone else's assets or create spam. Newsletter only via consent-based subscriptions with unsubscribe and owner-approved sending. POD requires product rights, supplier/fulfillment and returns verified. Micro-SaaS needs validated need, secure access, pricing/usage/cost limits and support process. Leave unfinished engines explicitly disabled.
- Lead generation uses authorized, consent-based sources and respects opt-outs; avoid bulk unsolicited outreach or fabricated leads.
- Introduce optional AI helpers where actually helpful: Market Research, Trend Intelligence, SEO, Distribution, Analytics, Digital Product, Finance, Quality Assurance, Optimization, Customer Support, Cost Control. These are capabilities/modules, not necessarily separate services or models. Add them one at a time in order of measured usefulness; each has scoped inputs, outputs, risk, budget, tests and failure isolation. Deterministic guard remains authoritative. Customer Support drafts but does not send without approved action.

**Phase 6 acceptance:** new engine has real business case, clear user-visible enabled/disabled status, independent testable typed module, limits and kill switch, valid compliance and approval gate, meaningful metrics, documented prerequisites and no fake revenue; only activate owner-selected engines with real configurations.

## Phase 7 — Performance feedback and optimization

- Build Analytics/Optimization capabilities to use actual measured data, not guesses: channel/category performance, qualified-click/conversion rates, observed average commission, expense, net margins, latency, human review time, owner rejection reasons and quality/failure rates. Separate estimates from confirmed results and analysis from advice.
- Implement controlled experiment definitions with hypotheses, target metrics and evaluation windows, normalized samples and caution with small data. Recommend new score weights and workflow changes for owner review; no self-modification of code, safety policy, permissions, spending limits, payout rules or live settings.
- Quality Assurance verifies sourced claims, schema and publication preview. Cost Control reports task/engine cost, uses rules/cache before LLM, enforces hard budgets, pauses failing expensive tasks. Avoid noisy daily alerts; generate summarized morning briefing (new opportunities, qualified candidates, reviews, genuine confirmed revenue, actual expenses, open issues and actionable health). If no data, state “not measured yet,” not sample numbers.
- Upgrade Admin HQ incrementally with coherent existing style: Executive dashboard, Revenue Engines, Opportunity Radar/score rationale, Agent Control, Approvals/preview, Content Studio, Distribution/receipt, Finance/Reconciliation, Intelligence/experiments, Security/Audit. Include honest status, permission boundaries, accessible mobile and error-state testing; no fake UI buttons for nonexistent features.

**Phase 7 acceptance:** metrics reproducibly derive from linked event/ledger records; missing data remains unknown; recommendation explains rationale and never changes production autonomously; cost budgets and global/engine pause work; audit trails readable; no reintroduction of fake data or approval bypass.

## Phase 8 — Production readiness and controlled release

- Verify exact production target from owner's Cloudflare configuration, required DB migrations and backup/rollback plan, authorized source/channel accounts, domain/API origins, private admin/webhook verification, consent/privacy review, observability, on-call/runbook, rate limits, key rotation and support process.
- Re-run typecheck, dry-run, unit/integration/API/browser builds, migration tests, adversarial authorization/replay/concurrency tests, sample-data exclusion, fresh data/expiry, alerting, budget/kill switches, and local smoke workflow. Document scope of every verification and remaining limitation.
- Present owner with staged deploy checklist, resource changes/cost estimates, current branch/diff, live-secret names and any manual changes needed, explicitly request approval for remote writes/deployments/public content. Use official APIs, verify current docs, and never place secret values in conversations or logs. Don't run `wrangler deploy`, remote `wrangler d1 execute`, `git push` to deploy-connected branch, real channel send, or any production-changing command until owner approves that action.
- After authorized release, read-only live smoke checks, limited owner-approved test/pilot actions, and reconciliation. Record actual evidence of live offers, delivery and confirmed commissions separately; do not claim revenue success until real evidence exists.

**Gate:** production deploy is owner-authorized, no open P0 issue, rollback possible, monitoring and business metrics honestly verified, and pilot limited to real capabilities.

## 4. Phase report format and handoff expectations

After each completed phase, update `docs/IMPLEMENTATION_PROGRESS.md` and present:

1. Phase number and outcome: PASS, PARTIAL or BLOCKED.
2. Changed files and a short explanation (particularly security/migrations/UI).
3. Tests run and actual output/exit status, explicit skipped tests and why.
4. Data/schema/infra changes and rollback strategy.
5. Actual functionality now available, limitations, security caveats, and remaining owner prerequisites.
6. Next phase tasks. Do not continue to risky external actions by interpreting “implement” as release permission.

Track acceptance criteria with checkboxes and evidence paths. Leave the workspace with clear, maintainable changes ready for owner review; do not fabricate implementation, tests, deployment or earning results.

## 5. Start execution now

Read the current repository state and instructions. Start **Phase 0** immediately, perform the actual **Phase 1** implementation and test it. Once Phase 1 gates pass, continue to Phase 2 and later safe local phases in order, as resources and authorization permit. If a gate requires a specific real account, source, credential, deployment or spending approval, finish the testable local work and present the precise blocker to the owner. Do not silently skip safeguards to accelerate monetization.

**Do not merely repeat this roadmap: implement the changes and return the engineering results.**
