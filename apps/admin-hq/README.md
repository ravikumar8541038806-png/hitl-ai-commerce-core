# Admin HQ

Private Command HQ dashboard for ClearDeal Hub. Static HTML + Tailwind CSS v4 + plain JavaScript.
Deploys to Cloudflare Pages. Dark theme.

## Access

The dashboard is gated by `ADMIN_AUTH_SECRET`.

1. The login screen asks for the admin secret.
2. The secret is kept in page memory until reload or logout.
3. Every API call sends it in the `X-Admin-Secret` header.
4. **Lock** clears the secret and returns to the login screen.

The secret is never stored on a server by this page. Use HTTPS and do not share the URL.

## Tabs

1. **Radar & Health** — overall status, counts, and one card per agent: status (`GREEN` / `YELLOW` / `RED`), last heartbeat, error count, circuit state, last error.
   - **Reset** calls `POST /api/hq/agents/:id/reset` (closes the circuit, sets `GREEN`, clears errors).
   - **Pause** calls `POST /api/hq/agents/:id/pause` (opens the circuit, sets `RED`).
   - Auto-refreshes every 30 seconds while the tab is visible.
   - **Run deal scan** calls `POST /api/hq/agents/deal-arbitrage/run`, then refreshes the dashboard. It is disabled in demo mode.
2. **Approval Queue (HITL)** — cards for `PENDING` items with `Approve` and `Reject` buttons.
   - Calls `POST /api/hq/approvals/:id/decide`.
3. **Leads & DLQ** — tables for `orders_leads` and `dead_letter_queue`.
   - Calls `GET /api/hq/orders` and `GET /api/hq/dead-letters`.
4. **Revenue Ledger** — net totals per stream (`AFFILIATE`, `CONTENT`, `B2B`, `POD`, `ARBITRAGE`), a form to log income or a payout, and recent entries.
   - Calls `GET /api/hq/ledger` and `POST /api/hq/ledger`.
   - "Payout out" is saved as a negative amount, so totals stay net.

## Config

Edit `public/config.js`:

```js
window.HITL_CONFIG = {
  API_BASE: "https://hitl-api-core.YOUR-SUBDOMAIN.workers.dev",
};
```

- When `API_BASE` is set, the login screen checks the secret against the API. Errors are shown; there is no mock fallback.
- On localhost with `?demo` and an empty `API_BASE`, the dashboard runs in **demo mode** with sample data. Any non-empty token unlocks it. This is for local preview only.

This file is public. Never put secrets in it.

## Build

```bash
npm run build -w @hitl/admin-hq
```

Output goes to `dist/`.

## Local preview

```bash
npm run preview -w @hitl/admin-hq
```

Serves `dist/` at `http://127.0.0.1:8797`.

## Deploy to Cloudflare Pages

Dashboard setup:
- Build command: `npm run build -w @hitl/admin-hq`
- Build output directory: `apps/admin-hq/dist`
- Root directory: repository root

Or deploy from the CLI after a build:

```bash
npx wrangler pages deploy apps/admin-hq/dist --project-name hitl-admin-hq
```

`public/_headers` adds security headers, `noindex`, and `Cache-Control: no-store`.

## Files

- `index.html` — login gate and dashboard shell.
- `public/app.js` — auth, API calls, demo data, rendering, tabs, forms.
- `public/config.js` — public runtime config (`API_BASE`).
- `public/favicon.svg`, `public/_headers`.
- `src/styles.css` — Tailwind entry file.
- `scripts/build.mjs`, `scripts/serve.mjs`.
