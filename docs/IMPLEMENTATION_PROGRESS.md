# Implementation progress

## Phase 0 PASS
- [x] main at 529e532 aligned with origin/main. Nine tracked edits match the handoff inventory plus untracked brief. Preserve in place, edit only targeted sections, no index changes. No AGENTS.md or standalone audit found in tracked sources.
- [x] Node 24.22.3, npm 11.19.1, Wrangler 4.175.0. npm run typecheck, npm run test:dry-run (8 checked, 6 candidates pending, simulated bot, breaker opened at 3), both workspace builds and npx --no-install wrangler deploy --dry-run --cwd workers/api-core exited 0 (67.41 KiB). Wrangler version probe had a log permission warning, redirected logs to TEMP for checks.
- [x] Existing Worker and DB identities and Pages configs retained. No local root .env or Worker .dev.vars observed. No live verification, migrations, release or revenue measurements. No infrastructure changes to undo.

## Phase 1 PASS for isolated acceptance tests
- [x] db/migrations/0001_review.sql, Worker db, adapters, handlers, Telegram, watchdog and both app scripts. Immutable ID per proposal, expiry, actor and decision source, guarded transactional publication and receipt, protected private callbacks and rate limits. Legacy unversioned rows remain stored but cannot publish. Inquiry rejection cancels the open lead. Review alone cannot send a quote.
- [x] scripts/safety.ts via tsx exited 0 using disposable Miniflare D1. Sandbox storage initialization failed, rerun outside sandbox passed. Missing, wrong and replayed events, private identity, admin denial, consent, compliance, edit rejection, expiry, pause, simultaneous decisions, production exclusion, DLQ cooldown, audit and CORS checked. Expected generic Request failed log during injected receipt failure. Zero deals after rollback, one after retry.
- [x] Typecheck, existing dry run (8/6/6), both workspace builds, JS syntax and Worker dry bundle (72.37 KiB) passed. No real bot, deployed Worker, browser or provider verified.
- Local shared secret only. Production HQ and storefront execution disabled. External outbox dispatch unsupported. Private notification failure needs HQ review. No legal certification. See ARCHITECTURE.md for recovery and setup.

## Phase 2 PASS for local task acceptance
- [x] core/framework.ts, agents 01 to 03, Worker orchestrator, scan adapter, HQ registry and db/migrations/0002_tasks.sql. Single enabled workflow for internal scans, leases, task references, dedupe, run limits, deterministic scoring and no paid model invocation. Other engines disabled.
- [x] scripts/safety.ts exited 0 including simultaneous manual and scheduled dispatch simulation, stale lease fencing, backoff, attempt cap, scoring, pause, budget exhaustion and scan to review to receipt trace. Phase 1 checks passed. Typecheck, dry simulation (8/6/6), both builds and dry bundle (77.74 KiB) exited 0.
- No live cron or network feed tested. Unknown scoring inputs remain unmeasured. Quote module planned. Recovery as in ARCHITECTURE.md.

## Phase 3 PASS for local fixture, BLOCKED for partner pilot
- [x] db/migrations/0003_offers.sql, Worker offers, db, routes, deal drafts and portal. Test-only normalized INR and USD observations, partner averages, exact origin, freshness and inventory, search and click IDs, authenticated test commission reports. Legacy scan remains a separate local workflow.
- [x] scripts/safety.ts via tsx exit 0 including INR, conflicting currencies, invalid sources, duplicate observation, replacement, unavailable and expired offers, authenticated pending, confirmed and reversed reports. Typecheck, dry run 8/6/6, builds, JS syntax and dry bundle 82.24 KiB passed.
- [ ] Real provider, data license, authorized tags, cost reports, price revalidation and one approved pilot listing require partner selection. No inferred revenue. No live adapter. Use snapshot recovery in ARCHITECTURE.md.

## Phase 4 PASS for isolated delivery acceptance
- [x] Worker distribution, index, offers, HQ and portal, db/migrations/0004_distribution.sql. Exact mock post version, destination, UTC schedule, audited approval, receipt reconciliation, briefing and all-time test balances. No transport wired in the Worker. Roll back with matched snapshot.
- [x] scripts/safety.ts exit 0 including concurrent claim, superseded, paused, destination mismatch, withdrawn source, ambiguous outcome, receipt recovery, repeat impressions, CTR and balance checks. Typecheck, dry run 8/6/6, both builds and dry bundle 88.90 KiB exited 0. Browser rendering unverified.
- [ ] Live channel, real visitor analytics, SEO research and scheduled private reports deferred. Owner requested local-only affiliate integration.

## Phase 5 PASS for synthetic service acceptance
- [x] agents/05_quote_drafter, Worker services, db, HQ, db/migrations/0005_services.sql and safety tests. Synthetic lead qualification, immutable revisions, mock destination and receipt, fulfillment, cancellation, sandbox draft catalog and manual minor-unit ledger. No real quote, product sale, refund, invoice or payment. Restore matching snapshot for rollback.
- [x] Initial compliance check caught missing legal links. Corrected template and test initialization. Final isolated suite exit 0 including fulfillment denial before receipt, old revision denial, exact approved mock payload, draft rights and manual ledger checks. Typecheck, dry 8/6/6, both builds and Wrangler dry bundle 95.90 KiB exit 0.
- Live terms, owner support details, fulfillment and accounting policy unverified.

## Phase 6 PASS for disabled evaluation, activation deferred
- [x] core/research.ts, Worker router and registry expose dated, attributed aggregate comparisons and engine prerequisites. No additional execution permissions, paid calls or outreach. No schema change.
- [x] Isolated suite exit 0 including duplicate/rights checks, comparable observations, incomplete confidence and inactive registry. Typecheck, dry 8/6/6, both builds and Worker dry bundle 99.37 KiB passed.
- [ ] No selected additional engine, proven demand, subscriber list or commercial rights. Any activation needs owner selection and separate validation.

## Phase 7 PASS for local evaluation
- [x] db/migrations/0006_evaluation.sql, Worker evaluation and admin HQ. Aggregate review latency, channel outcomes, category conversions, manual net and expenses by currency, advisory comparisons, recent bot actions. No setting changes from reports. Owner confirmed new engines stay disabled.
- [x] Isolated suite exit 0 including reversals, missing observations, sample and time guardrails. Corrected D1 result typing after initial typecheck failure. Rerun passed. Dry 8/6/6, both builds, syntax checks and Wrangler dry bundle 104.13 KiB passed.
- [x] scripts/preview-local.mjs with localhost-only overrides. Initial sandbox loopback timed out. Fresh unrestricted loopback preview at 390 by 844 showed distinct empty/error states, labeled consent and search, locked HQ and no horizontal overflow. No authenticated visual test yet.
- [ ] UX remains incremental. No automatic optimization, live measurements or attribution of unlinked expenses. Snapshot rollback as documented.

## Phase 8 PARTIAL, production BLOCKED
- [x] scripts/safety.ts, scripts/preview-local.mjs, database and Worker docs, RELEASE_CHECKLIST.md. Final typecheck, offline dry workflow 8 checked / 6 pending, both frontend builds, node --check for both bundles, git diff --check, and Wrangler dry bundle 104.29 KiB (27.16 KiB gzip) exited 0. No deployment.
- [x] Final isolated tsx scripts/safety.ts exit 0 outside sandbox. All six migrations applied over a seeded synthetic baseline in Miniflare D1. Existing rows retained, unversioned approval denied, production HQ denied, manual agent excluded from stale alerts and watchdog recovery checked. D1 rejected PRAGMA integrity_check with SQLITE_AUTH. Used separate in-memory Node SQLite for full schema integrity and D1 for foreign_key_check plus receipt-to-approved-payload consistency. Deliberately injected transaction failure logs a generic Request failed line.
- [x] No new cloud resources, owner data, credentials, posts, transactions or pushes. Existing Pages settings and resource identities retained.
- [ ] No live configuration validation, remote migration, backup restoration, pilot, actual earnings or production release. Local-only identity, provider, transport, catalog and service limits remain. See RELEASE_CHECKLIST.md for authorization, staging and rollback prerequisites.
## StambhaOne public links

Local homepage and Legal Center use ClearDeal Hub by StambhaOne and link to YouTube, Facebook and X. Public portal build, generated HTML checks for both pages and git diff whitespace checks passed. No deployment. Cloudflare Pages listed only an unrelated education site and the configured Worker serves an API. Confirm the storefront URL before adding backlinks. Public Telegram bot and other unverified profiles excluded.

Pinterest Business onboarding completed. Verified @stambhaone branding and YouTube link in the signed-in profile. Added Pinterest to both local footers. Rebuild and both generated Pinterest link checks passed. No deployment.
Telegram public channel and bot registered and public previews checked. Both local footers rebuilt and both Telegram links verified in each output. No bot backend, production deployment or private approval changes.

## Order 010 - StambhaOne public portal
- Local redesign completed with ClearDeal Hub as shopping section, responsive SVG artwork, metadata, social links, disclosures, offer discovery and a client-only two-price calculator. Existing inquiry consent and human review remain in place.
- Passed portal build, node --check public/app.js, node scripts/test-portal.mjs (synthetic data only), typecheck and git diff --check. Safety suite passed outside sandbox after Miniflare initialization failed inside it.
- Browser checks at 1440 and 390 CSS px, mobile menu open/close, Legal Center, empty inquiry validation, 100 vs 80, equal totals and reset passed. No real inquiry submitted.
- Public API returned an empty deals list directly. Local browser showed fetch fallback. Confirm allowed storefront origin and live inquiry connectivity before launch. No production changes. Deployment requires founder approval.

## Order 011 - Cloudflare readiness
- Dashboard confirmed main b495291 active at 100% on API Worker 71aa3a39. No portal build in that job. HTTPS root serves API metadata and public deals returned an empty array.
- Proposed stambhaone.pages.dev origin received 403 on OPTIONS /api/orders. No order submitted. Domain assignment unconfirmed.
- Prepared Pages CSP and cache headers locally. Build, generated header check, portal fixtures and diff check passed. No production changes made. Pending founder approval for separate Pages project and exact production PUBLIC_ORIGIN configuration, followed by live checks.

### Order 011 released with founder approval
- Created Git-integrated Pages project https://stambhaone.pages.dev on main. Initial b495291 storefront loaded. Commit 7235cda automatically deployed Pages 2be13fb9 and Worker 9a7b3404 at 100% traffic. This supersedes the pending release note above.
- Live browser verified homepage, images, calculator (120 vs 90), Legal Center and empty published inventory. Production-origin OPTIONS /api/orders returned 204 with exact allow-origin. No live order or payment. Cache and CSP confirmed on JS and CSS. Direct CLI homepage and discovery.svg checks reset despite successful browser loads.
- Update and revert instructions in docs/STAMBHAONE_UPDATES.md. Social profile backlink updates remain separate.
Order 012 completed for six profiles. Verification scope and Telegram preview limitation recorded in STAMBHAONE_ACCOUNTS.md. No deployment or bot automation changes.

## Order 013 - public Telegram backend
- Implemented POST /api/webhooks/telegram-public, disabled by default. Dedicated secret, direct human messages only, fixed command replies, 90-second freshness check, duplicate suppression and 10 valid attempts per chat per minute. Uses existing temporary D1 counters. No raw user messages saved by handler. No changes to private approvals.
- Typecheck and full isolated Miniflare safety suite passed. Registration script syntax and three offline mocks passed (wrong identity, conflicting URL, correct registration). No actual Telegram delivery tested.
- Pending explicit production approval. Deploy through main, configure a distinct random PUBLIC_BOT_WEBHOOK_SECRET (32-256 URL-safe characters) as an encrypted Worker secret and PUBLIC_BOT_ENABLED=true in the Worker configuration. Ensure request_limits migration exists. Never reuse private credentials. From a trusted local PowerShell session run ./scripts/register-public-bot.ps1 with masked inputs. No tokens in Git or chat. Test all commands in a private chat and verify replies before updating offline labels. Disable the public flag to stop replies. No fulfillment, purchases or broadcasts.

## Order 014 - commercial launch foundation
- Added opt-in D1 preparation for four missions on the existing Worker cron, per-slot idempotency, lease recovery, transient retries, shared and per-mission daily limits, zero paid budget, HQ monitoring and an expiring production preparation gate. No deployment or schema migration. Reference docs/COMMERCIAL_LAUNCH.md.
- Added six first-party channel drafts and reviewed-only HQ decisions. No live publishing transport. Instagram Business conversion, logo, category and bio confirmed. Website social links edited locally. Clickable Instagram link requires mobile.
- Isolated D1 recovery tests exposed fractional time-slot IDs. Corrected SQLite integer division, then reran safety suite successfully. Three logged product failures are deliberate trigger injections. Verified consent isolation, concurrent ticks, daily caps, retry exhaustion, expired lease recovery and Instagram approval with no delivery record. Typecheck, dry run, portal fixture tests, both builds, admin JS syntax and campaign preview passed. Admin dashboard was build-tested only.
- Pending production authorization, secure live owner review, provider selection and publishing credentials. No revenue, contact, delivery or payment claimed. Existing Order 013 changes preserved.

## Order 015 | Promo Starter | Local founder review
- Proposed INR 1,499 solo pilot. See launch-015/START.md, ORDERS.md and CAMPAIGN.md. StambhaOne-Launch-015.zip contains 15 reviewed kit files. Two fictional samples and a house ad rendered with scripts/starter.py.
- Portal #starter uses existing consent-based Design & Content inquiry. Local portal build and fixture tests passed including preservation of existing inputs and unchecked consent. Six portfolio assets copied to dist.
- FFprobe and FFmpeg decode checked three 1080x1920 H.264 videos, each 360 frames and 15 seconds. Reviewed three frames each. Pillow verified six PNGs and dimensions. ZIP integrity passed. Export times 10.83, 11.42 and 9.07 seconds per set. Client labour unmeasured.
- Pending founder price, slot, invoicing, terms, payment and release approvals. Verify private inbox and delivery, live protected inquiry retrieval and mobile layout before respective launches. Affiliate shortlist only. No customer transaction, send, deployment, application or spend.

## Consolidated launch decision | #013 + #014 + #015
**Private pilot only. Hold production.** This decision supersedes earlier campaign timing. No deployment, public upload, publishing, spend or verified revenue in this execution. Do not push main while auto-deployment is linked.

### One sellable service
Promo Starter at proposed INR 1,499 total. One 15-second vertical silent promo, matching feed and Story PNGs, one revision. First proof target three business days after acceptance and complete assets. Reserve four hours for one pilot at a time. No real client turnaround measured. Hindi voice is a private quality demonstration only until usage rights and pronunciation are cleared. Existing silent scope and public listing unchanged.

### Execution evidence
1. #013 public bot remains optional and disabled. #014 scheduling remains preparation-only. No customer files or payment instructions through Telegram. Reused authenticated review, consent and quote paths. Production service execution remains locked.
2. #015 [Hindi proof](launch-015/Ember-Hindi.mp4) uses three Swara Hindi synthetic speech takes generated online from fictional copy only, original synthesized accompaniment and burnt-in English translations. [Frame review](launch-015/narrated.jpg) checked all three scenes. FFprobe confirmed H.264 1080x1920 and AAC, both 15 seconds. Full FFmpeg decode returned zero. Human listening and mobile review pending.
3. Strengthened test-only fulfillment to require owner confirmation of customer proof approval, verified settlement and file receipt. Typecheck, portal fixtures and isolated Miniflare safety suite passed including consent, revised INR 1,499 quote, rejection of stale and premature approvals, exact mock quote delivery, missing confirmations, duplicate fulfillment and closure. Three injected mission failures exercise retries. Confirmations are manual assertions, not payment or delivery integrations.
4. [Private sample handoff](launch-015/Ember-review.zip) extracted into a temporary recipient directory. All three files matched originals byte for byte. ZIP SHA256 2b63283d941189bc0643fbcb924e76917d32e4c65e3a9aad46d939e40317d9fe. This is an unencrypted sample. Never use a public ZIP for customer files.

### Pending and required founder actions
- Approve pilot price, available time, invoice and tax handling, payment method and terms. Listen to the proof and confirm commercial voice rights or supply a cleared replacement before external use.
- Live protected HQ access, inbox receipt, recipient permissions, settlement and final delivery remain unverified. No real orders or payment tests. Existing automated quotes only support test addresses.
- **Next step** Approve a no-payment rehearsal using a second founder-controlled mailbox. Follow [order desk](launch-015/ORDERS.md). Verify consent, inbox retrieval, explicit quote and proof acceptance, restricted file download, denial to unrelated identities, matching files, acknowledgement and access revocation. Keep payment marked untested. Record evidence without personal data. Require separate explicit approval for deployment, each external publication and any expenditure.

## Final no-payment rehearsal | Partial | Production HOLD
- Local isolated suite passed. Consent, unauthorized rejection, authenticated test HQ retrieval of the exact brief and contact, versioned INR 1,499 mock quote, stale rejection and explicit simulated approval passed. Missing payment blocked fulfillment with status APPROVED. Separate synthetic positive fixtures are not real transactions. Production HQ remained locked in tests. No real customer inquiry, quote acceptance or live HQ access verified.
- Business Drive sign-in and ownership verified. Three silent fictional Ember assets uploaded privately. Drive showed Restricted on all three, then Access updated after sending a viewer-only invitation to the designated founder account with INR 0 due. No narrated content shared. Recipient sign-in, download comparison, anonymous denial and post-revocation checks pending. Revoke after testing. No personal recipient details stored here.
- Listened to all 15 seconds and decoded 360 frames. Integrated loudness -22.1 LUFS and true peak -5.1 dBFS. Clear voice, final latte pronunciation needs revision. Commercial rights unconfirmed. See [rights review and launch gates](PRODUCTION_APPROVAL.md).
- Portal fixtures and production build passed. [Master Content Registry](MASTER_CONTENT_REGISTRY.md) indexes 24 files. Portal review 01 passed 14-file allowlist, archive integrity and byte checks. No deployment, public publishing, payment, new expense or verified revenue.
- Founder action next is second-account sign-in for the restricted download test. Then verify denial and revoke. Resolve live owner intake before requesting exact deployment approval. Do not push main.

## Restricted delivery follow-up | HOLD
- Both business owner and designated recipient logins verified. Owner showed the named Viewer and Restricted on SO-001 through SO-003. Recipient Shared with me and filename search did not show the files. A usable direct link could not be retrieved from Drive copy controls. No download or byte match established.
- Removed temporary viewer from exactly those three files. Drive confirmed Access updated. After reload all three remained business-owned without Shared indicators. No temporary grant remains. Direct anonymous and revoked-link denial unverified.
- Next rehearsal should capture working restricted links before sharing, then verify guest denial, recipient readback against registry and denial after removal. Founder to confirm a new private test window before re-sharing. Live HQ retrieval and narration rights still pending. No deployment, public post, payment, spend or verified revenue.

## Email-first pilot 02 | Awaiting approval
- Sent SO-EMAIL-01 once from the business inbox to the designated founder inbox. Recipient Gmail showed Inbox and all three Ember attachments. Downloaded the recipient ZIP and compared all three filenames and every byte against the silent originals. Passed. No order, payment, quote acceptance or revenue. Email is not revocable.
- [Approval and manual workflow](EMAIL_APPROVAL.md) supersede review 01 for this pilot. [Exact 14-file website ZIP](Portal-email-02.zip) and [hashes](Portal-email-02.sha256). Build and portal fixtures passed. Separate release script checked JS syntax, two email links, privacy anchor, six assets, absence of order form and order endpoint, allowlist and ZIP readback. Standard build unchanged. Only the reviewed ZIP is the candidate.
- No push, deployment, public post, automation change or expense. Narration held for rights. Live mobile/email-client checks pending. Founder to confirm terms, availability, invoice handling and exact site approval before release. Record rollback target before publishing.

## Portal-email-02 | Founder approved | Deployment blocked at preflight
- Approved SHA-256 ab572ccbc9d9037118b5a95212bca9c1cbfcc6d692c31b4e5ee46613b0993f3f matched the ZIP. Archive integrity and all 14 file hashes passed.
- Existing Cloudflare CLI account had no matching StambhaOne Pages project. Exact production deployment lookup returned project not found (8000007). Automatic browser review blocked the dashboard because the available identity could expose unrelated private projects. Historical Order 011 deployment cannot establish current rollback.
- No deployment, push, backend change, posting, financial activity or revenue. No change to account credentials. Approval remains limited to this website ZIP.
- Founder action needed to authenticate the Cloudflare account that owns stambhaone.pages.dev. Next verify project, production branch, current healthy deployment ID and rollback availability before uploading the same archive. Then verify live email links, samples and legal pages per EMAIL_APPROVAL.md.

### Authentication follow-up | Still blocked
Automatic review denied opening even the Cloudflare login page because the existing browser identity was unconfirmed after the account mismatch. No account data inspected or changed in this attempt. Founder must open the official login manually and confirm StambhaOne Pages is visible. Production target and rollback remain unverified. No deployment, push, backend change, social activity, spend or revenue. Resume with target and rollback checks using the unchanged approved email release 02.
