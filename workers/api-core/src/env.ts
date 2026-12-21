// Environment bindings for hitl-api-core.
// Secrets come only from Worker bindings and env vars. No secret is hardcoded.

export interface Env {
  SCAN_INTERVAL_MINUTES?: string;
  MISSION_PREP_ENABLED?: string;
  MISSION_PREP_AUTHORIZATION?: string;
  TEST_SERVICES?: string;
  MOCK_CHANNEL?: string;
  GLOBAL_PAUSE?: string;
  STAGE?: 'local' | 'test' | 'production' | 'staging';
  HQ_ORIGIN?: string;
  PUBLIC_ORIGIN?: string;
  TELEGRAM_OWNER_ID?: string;
  PRIVATE_BOT_ENABLED?: string;
  PUBLIC_BOT_ENABLED?: string;
  PUBLIC_BOT_WEBHOOK_SECRET?: string;
  EXECUTION_ENABLED?: string;
  DEALS_ENABLED?: string;
  MERCHANT_ORIGIN?: string;
  MIN_SAVING_PERCENT?: string;
  DEAL_SOURCE?: string;
  /** Cloudflare D1 binding from wrangler.toml. */
  DB: D1Database;
  /** Telegram bot token from @BotFather. */
  TELEGRAM_BOT_TOKEN?: string;
  /** Telegram chat ID of the owner. Only this chat can use the bot. */
  TELEGRAM_CHAT_ID?: string;
  /** Required secret token checked against X-Telegram-Bot-Api-Secret-Token. */
  TELEGRAM_WEBHOOK_SECRET?: string;
  /** Shared secret for Admin HQ routes (X-Admin-Secret header). */
  ADMIN_AUTH_SECRET?: string;
  /**
   * Optional public/legal JSON price feed URL for 04_deal_arbitrage.
   * When empty or not set, the agent cannot scan.
   */
  DEAL_FEED_URL?: string;
}
