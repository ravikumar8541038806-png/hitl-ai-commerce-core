# ClearDeal Hub local operations

Use Node 24 and the locked workspace dependencies. Run npm run test:safety for a disposable Miniflare D1, npm run test:dry-run for the in-memory simulation, and npm run typecheck. The tests need no cloud credentials. For local UI work use independent local bindings and point local Pages previews at the local Worker. Keep production config and IDs unchanged. No KV required.

## Recovery
Start a new database with db/schema.sql then apply db/migrations in numeric order once. Before upgrading existing data, stop writers, export the database securely, verify restoration on a disposable copy and compare row counts. Apply only missing migrations to that copy first. If a check fails, disable execution, restore the matching snapshot and code together, then reconcile decision IDs and receipts before resuming. Do not replay ambiguous sends. Remote writes require owner approval.

## Access and review
Set STAGE to local only on loopback, with exact HQ_ORIGIN and PUBLIC_ORIGIN. Keep ADMIN_AUTH_SECRET random (at least 32 characters) in ignored Worker .dev.vars. Rotate by replacing it and restarting, then verify the old value fails. Clear previous browser storage. HQ accepts 90 requests per minute per client, inquiries five. Require identity access before deploying HQ. Review customer deletion requests in HQ, verify identity separately and erase contact, name and details when the inquiry closes unless required for recordkeeping. Check legacy proposal payloads and backups separately. Owner and counsel must review retention, applicable rights, affiliate disclosures and refund terms before launch.

Local test publication requires DEALS_ENABLED and EXECUTION_ENABLED set to true, an exact MERCHANT_ORIGIN and DEAL_SOURCE. DEAL_FEED_URL is an authorized HTTPS endpoint. Unversioned proposals need resubmission. Review cards identify immutable versions. Internal deal publication and success receipt commit together. For a failed feed load use authenticated POST /api/hq/agents/deal-arbitrage/run?retry=feed-load after fixing configuration. Maximum three retries with a minute cooldown. Inspect other failures manually. Never replay old payloads.

Leave PRIVATE_BOT_ENABLED off without approval. Private operation requires TELEGRAM_BOT_TOKEN, TELEGRAM_OWNER_ID matching TELEGRAM_CHAT_ID, and TELEGRAM_WEBHOOK_SECRET. Rotate at the provider and binding together with messaging disabled. Review ambiguous callback outcomes in HQ and issue a fresh command if necessary. No customer details belong in Telegram.

## Task dispatch
The single scan engine has a daily limit of 48 starts including retries. Other engines and paid calls have zero budget. Set GLOBAL_PAUSE=true to block scans and publication. SCAN_INTERVAL_MINUTES is optional (30 to 1440). The watchdog runs every five minutes. With scheduling configured, each tick can process one queued scan. Manual scans deduplicate for one minute. Leases expire after 15 minutes. Three attempts maximum. Inspect expired and failed tasks before issuing new requests. Daily counters use UTC.

## Synthetic workflows
Only STAGE=test enables local offer observations and test commission imports. Use scripts/safety.ts as an executable example. Test POST /api/hq/posts takes an offer subject, brief or detail style, a time with explicit offset and optional prior revision. MOCK_CHANNEL must use the mock- prefix. Only an injected test transport can claim a delivery. Uncertain delivery must be reconciled against a matching receipt. No automatic resend.

TEST_SERVICES=true permits only isolated test workflows. POST /api/hq/quotes accepts a synthetic order ID, qualified flag, scope, terms, days, minor, currency and ownerContact. Only .test email contacts are eligible. Approve the specific version through HQ. POST /api/hq/fulfillment changes status after review. Product drafts require title, content, rights and support. Manual ledger entries are records only. REFUND requires a negative amount with evidence in notes.
