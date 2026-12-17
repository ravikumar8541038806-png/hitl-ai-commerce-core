// Environment bindings for hitl-api-core.
// Secrets come only from Worker bindings and env vars. No secret is hardcoded.

export interface Env {
  /** Cloudflare D1 binding from wrangler.toml. */
  DB: D1Database;
  /** Telegram bot token from @BotFather. */
  TELEGRAM_BOT_TOKEN?: string;
  /** Telegram chat ID of the owner. Only this chat can use the bot. */
  TELEGRAM_CHAT_ID?: string;
  /** Shared secret for Admin HQ routes (X-Admin-Secret header). */
  ADMIN_AUTH_SECRET?: string;
  /**
   * Optional public/legal JSON price feed URL for 04_deal_arbitrage.
   * When empty or not set, the agent uses the bundled sample-feed.json.
   */
  DEAL_FEED_URL?: string;
}
