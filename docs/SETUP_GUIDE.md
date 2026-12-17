# Setup Guide

## 1. Prerequisites

- Node.js 20 or newer.
- A Cloudflare account.
- A Telegram bot from @BotFather.
- Wrangler CLI for Cloudflare commands.

## 2. Local Environment

1. Copy `.env.example` to `.env`.
2. Fill in the placeholder values in `.env`.
3. Never commit `.env` or `.dev.vars`.

Local Worker secrets use a `.dev.vars` file, which is ignored by git.

## 3. Cloudflare Resources

Create these resources before the first deploy:

- One D1 database (binding name: `DB`).
- One KV namespace (binding name: `KV`).

Then put the real IDs into `workers/api-core/wrangler.toml`.
Placeholder binding blocks are already in that file.

## 4. Secrets

Set these Worker secrets in Cloudflare. Do not keep them in code:

- `TELEGRAM_BOT_TOKEN`
- `TELEGRAM_CHAT_ID`
- `ADMIN_AUTH_SECRET`

`CLOUDFLARE_ACCOUNT_ID` is used by the CLI, not by the Worker.

## 5. Next Steps

1. Add the D1 schema in `db/schema.sql`.
2. Add shared code in `core/`.
3. Add agent modules in `agents/`.
4. Add the Worker entry point and routes in `workers/api-core/`.
5. Add the Public Portal and Admin HQ pages.
6. Connect the Telegram webhook and approval flow.

Status: setup steps only. No commands are included yet.
