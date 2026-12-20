# Public Portal

Public storefront for ClearDeal Hub. Static HTML + Tailwind CSS v4 + plain JavaScript.
Deploys to Cloudflare Pages with no server code.

## Pages

- `index.html` — homepage:
  - hero and overview,
  - Best Deals / price comparison cards from `GET /api/deals`,
  - Services & Custom Orders form that posts to `POST /api/orders`,
  - footer with legal links.
- `legal.html` — Privacy Policy, Terms of Service, Refund & Shipping Policy, Affiliate & Ad Disclosure.

## Config

Edit `public/config.js` and set `API_BASE` to your Worker URL:

```js
window.HITL_CONFIG = {
  API_BASE: "https://hitl-api-core.YOUR-SUBDOMAIN.workers.dev",
};
```

Leave `API_BASE` empty to call `/api` on the same origin.
This file is public. Never put secrets in it.

## Availability

Empty and unavailable results are displayed separately. No fallback offers are shown.

## Build

```bash
npm run build -w @hitl/public-portal
```

The build copies `index.html`, `legal.html`, and `public/*` into `dist/`, then compiles
`src/styles.css` into minified `dist/styles.css`.

## Local preview

```bash
npm run preview -w @hitl/public-portal
```

Serves `dist/` at `http://127.0.0.1:8798`.

To test the live API locally, start `workers/api-core` with `npm run dev -w @hitl/api-core`
and point `API_BASE` in `public/config.js` to that local URL. Rebuild after you change it.

## Deploy to Cloudflare Pages

Dashboard setup:
- Build command: `npm run build -w @hitl/public-portal`
- Build output directory: `apps/public-portal/dist`
- Root directory: repository root

Cloudflare Pages project `stambhaone` publishes https://stambhaone.pages.dev from main. The separate API Worker builds from the same repository. Keep PUBLIC_ORIGIN in workers/api-core/wrangler.toml equal to the production origin without a trailing slash. Verify GET /api/deals and an OPTIONS preflight for /api/orders with that Origin after any domain change. Keep HQ_ORIGIN separate.

The Pages security policy in public/_headers restricts connections to the storefront and the configured API. Update connect-src alongside any change to the production API host. The local preview server does not apply Pages headers.

## Files

- `index.html` — homepage.
- `legal.html` — legal pages with section anchors: `#privacy`, `#terms`, `#refund-shipping`, `#affiliate-disclosure`.
- `public/app.js` — deals loading, order form validation and submit, mobile menu.
- `public/config.js` — public runtime config (`API_BASE`).
- `public/favicon.svg` — site icon.
- `public/_headers` — Cloudflare Pages headers.
- `src/styles.css` — Tailwind entry file.
- `scripts/build.mjs` — copies static files to `dist/`.
