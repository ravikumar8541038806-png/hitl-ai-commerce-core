# StambhaOne commercial launch • Order 014

## First commercial pilot

Start with one human-reviewed B2B automation inquiry. The storefront already has a service form and a free price calculator. No affiliate contract or paid model is needed for this pilot.

1. Confirm fulfillment capacity, currency, scope, turnaround, revision limit and payment/refund terms. Suggested scope for review is cleaning one spreadsheet and producing a repeatable summary report. Do not promise pricing or delivery until approved.
2. Verify production D1 migrations 0001–0006, access and consent handling before collecting real customer data. The production HQ API remains locked. Establish a founder-only production review path before relying on live intake. Do not copy real leads to test environments.
3. In local HQ, use synthetic inquiries to test triage. An inquiry is not a quote. Check consent again on the current record, confirm scope and terms, then require a separate decision for the exact quote and recipient. Quote delivery remains a test adapter.
4. Track only verified inquiries, accepted quotes, supported receipts and reversals. Never count drafts, clicks or proposed prices as revenue.

## Runtime

Use npm run preview:campaign for an offline text preview. See [the six platform drafts](CAMPAIGN_014.md). The Instagram caption needs carousel artwork, YouTube needs a video and Pinterest needs a pin image before review for publication. These drafts use first-party material, and no platform was contacted by this command.

The existing five-minute Worker tick invokes internal preparation when MISSION_PREP_ENABLED is exactly true. Local and test use disposable D1 with all six existing migrations. No additional schema change is needed. Hosted stages are blocked except for an explicitly configured production window. GLOBAL_PAUSE=true stops preparation. Execution, private Telegram and commercial preparation are separate controls.

| Mission | Existing agent and input | UTC interval | Daily attempt cap |
| --- | --- | --- | --- |
| Autonomous Commerce | 04 deal arbitration, fresh pending offers with compliance passed | 6 hours | 6 |
| AI Media and Audience Growth | 03 drafter, first-party calculator campaign with 02 compliance checks | 24 hours | 3 |
| Digital Products and Services | 02 compliance, rights/support checklist and consenting design/custom leads | 12 hours | 4 |
| AI Business Services | 05 quote preparation, consenting new B2B inquiry IDs | 2 hours | 15 |

These are internal preparation jobs. Existing scan and quote execution restrictions still apply. No AI provider or paid model is connected. Each review list is a snapshot of at most 25 items. Check full HQ records for larger backlogs. Editorial IDs are fixed per channel and campaign version to prevent repeated proposals. New or expired campaigns require a reviewed new version and fresh decisions.

D1 tasks use a two-minute lease, one running task per engine, three attempts per slot and five/ten-minute backoff. The next available cron tick handles due work. An expired slot becomes failed instead of replaying old work. Failed jobs stay visible. Check local HQ radar and authenticated GET /api/hq/missions for usage, outcomes and review expiry. The 48-attempt daily budget includes affiliate scans. An open agent circuit blocks its preparation. Paid budget is zero. The cap covers job attempts, not Cloudflare platform billing.

## Authorization boundaries

- No push to main until the founder authorizes the release. Main deploys both the site and Worker automatically. Review all pending changes, including the independent Telegram work.
- For internal production preparation only, an authorized operator must separately set MISSION_PREP_ENABLED=true and protect MISSION_PREP_AUTHORIZATION as a Cloudflare binding. Format is internal-v1:approval_reference:start:end with an 8–64 character alphanumeric, underscore or hyphen reference and ten-digit UTC epoch seconds. Maximum seven days. Remove or disable for immediate revocation. This is an operator-managed time gate, not a signature or identity check. Limit Cloudflare write access and retain founder approval outside the app.
- Editorial approvals are local/test HQ only. They never enqueue external delivery. Before connecting senders, require explicit founder approval for the exact content, assets, destination, account, schedule and expiry. Require platform credentials, granted publishing scopes, duplicate prevention and receipt verification per channel. The public Telegram bot needs its own separate activation. No private bot token reuse.
- Affiliate work needs a selected provider, authorized feed, attribution rules, disclosure and approved merchant domains. Digital products need rights evidence, support and refund terms. Business automation needs customer consent and data handling safeguards. Payments, paid AI and ads each need separate authorization.
- Instagram Business access is confirmed. The website is text in the bio. The mobile app is required for a clickable profile link. No publishing API access has been granted.
