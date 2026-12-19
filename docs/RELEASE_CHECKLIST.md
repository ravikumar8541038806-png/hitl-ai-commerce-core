# Controlled release checklist

**Hold release.** The owner chose local affiliate testing and disabled expansion. No permission for remote writes, paid services, publication or deployment has been given.

## Local evidence
- [x] Branch main at 529e532. Working tree includes the nine owner edits and untracked handoff. Before adding this checklist Git reported 32 modified tracked files and 17 untracked entries including the migrations directory. Review git status -sb, git diff and untracked files together. Nothing staged or pushed.
- [x] Worker hitl-ai-commerce-core and hitl-commerce binding DB retained from local configuration. No new resources, KV, paid providers or purchases. Current local work requires no incremental cloud resources. Actual live cost is unknown pending account plan, request volume, D1 reads/writes, retention, logs and provider prices.
- [x] See IMPLEMENTATION_PROGRESS.md and scripts/safety.ts for isolated checks. No pilot results or confirmed real earnings.

## Before any remote change
- [ ] Independently confirm account, Worker and Pages project names, D1 binding and database, domains, DNS, staging isolation, deployment triggers, branch protections and current provider documentation. Local names alone do not establish the remote target.
- [ ] Add production identity verification and short sessions before enabling HQ. Local ADMIN_AUTH_SECRET is intentionally rejected outside local/test. Configure exact HQ_ORIGIN and PUBLIC_ORIGIN. Verify rate limits, access revocation, retention and incident response.
- [ ] Confirm current support contact, approved terms, cancellation, refund, tax, privacy, consent and data deletion procedures. Review legal pages with appropriate counsel. Legacy inquiries may contain details in the queue.
- [ ] Obtain explicit partner authorization before building a live source. Verify permitted tracking, disclosure, data rights, normalized prices, revalidation and reversal reports. Keep synthetic observations, catalog and mock channels isolated. Do not switch a public environment to test.
- [ ] Authorize private messaging separately. Verify TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, TELEGRAM_OWNER_ID and TELEGRAM_WEBHOOK_SECRET via protected configuration. Validate rotation and failure handling. Public channel delivery requires a separate official transport, verified destination and approval of each payload. No payments or outreach.
- [ ] Verify alert delivery and monitoring for failed jobs, missed cron, queue growth, receipt ambiguity, cost limits and unauthorized access. Assign an incident owner and test recovery. Retest authenticated HQ on mobile and desktop.
- [ ] Estimate costs from actual plan and traffic before provisioning. Get explicit owner sign-off for the named staging resources, migrations and changes. Stop writers, secure a backup and prove restore on an isolated copy. Apply only missing versions in order. Reconcile row counts, approval references and receipts. Roll back code and data together using ARCHITECTURE.md.
- [ ] Repeat all local checks against the candidate release and authorized staging setup. Resolve every safety blocker. Request separate explicit authorization for the exact production change and pilot scope. Never infer publishing permission from deployment approval.
- [ ] After authorized deployment perform read-only smoke checks, then review one genuine approved offer with its evidence and reconcile provider receipts. Pause on mismatch. Keep measured commissions separate from manual records and forecasts.
