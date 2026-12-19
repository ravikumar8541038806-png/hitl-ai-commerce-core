// Telegram Bot API helpers. Token and chat ID come only from env bindings.

import type { ApprovalType } from '../../../core/types';
import type { Env } from './env';

const TELEGRAM_API_BASE = 'https://api.telegram.org';
const TELEGRAM_TIMEOUT_MS = 10_000;

export interface TelegramCallResult {
  ok: boolean;
  description?: string;
}

interface TelegramApiResponse {
  ok?: boolean;
  description?: string;
}

export interface ApprovalCardInput {
  id: string;
  type: ApprovalType;
  title: string;
  /** Optional short line shown under the title. */
  summary?: string;
}

async function callTelegramApi(
  env: Env,
  method: string,
  payload: Record<string, unknown>,
): Promise<TelegramCallResult> {
  const token = env.TELEGRAM_BOT_TOKEN;
  if (env.STAGE==='test' || !token || env.PRIVATE_BOT_ENABLED !== 'true' || !env.TELEGRAM_WEBHOOK_SECRET?.trim() ||
      !env.TELEGRAM_OWNER_ID || env.TELEGRAM_OWNER_ID !== env.TELEGRAM_CHAT_ID ||
      !/^[1-9]\d+$/.test(env.TELEGRAM_OWNER_ID)) {
    return { ok: false, description: 'TELEGRAM_BOT_TOKEN is not set.' };
  }

  try {
    const response = await fetch(`${TELEGRAM_API_BASE}/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TELEGRAM_TIMEOUT_MS),
    });

    let data: TelegramApiResponse = {};
    try {
      data = (await response.json()) as TelegramApiResponse;
    } catch {
      data = {};
    }

    if (response.ok && data.ok === true) {
      return { ok: true };
    }
    return {
      ok: false,
      description: `Telegram API returned HTTP ${response.status}.`,
    };
  } catch (error) {
    return {
      ok: false,
      description: 'Telegram request failed.',
    };
  }
}

/** Sends a plain text message to the owner chat (TELEGRAM_CHAT_ID). */
export async function sendTelegramMessage(env: Env, text: string): Promise<TelegramCallResult> {
  const chatId = env.TELEGRAM_CHAT_ID;
  if (!chatId) {
    return { ok: false, description: 'TELEGRAM_CHAT_ID is not set.' };
  }
  return callTelegramApi(env, 'sendMessage', {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
  });
}

export function buildApprovalCardText(card: ApprovalCardInput): string {
  const lines = [
    `Approval needed: ${card.type}`,
    card.title,
  ];
  if (card.summary) lines.push(card.summary);
  lines.push(`ID: ${card.id}`, '', 'Choose Approve or Reject below.');
  return lines.join('\n');
}

/**
 * Sends a concise approval card to the owner chat with inline Approve / Reject
 * buttons. Button data is `approve:<id>` and `reject:<id>`.
 */
export async function sendTelegramApprovalCard(
  env: Env,
  card: ApprovalCardInput,
): Promise<TelegramCallResult> {
  const chatId = env.TELEGRAM_CHAT_ID;
  if (!chatId) {
    return { ok: false, description: 'TELEGRAM_CHAT_ID is not set.' };
  }
  const row = await env.DB.prepare("SELECT payload_json,expires_at FROM approval_queue WHERE id=? AND target='STOREFRONT' AND status='PENDING' AND compliance_status='PASSED'")
    .bind(card.id).first<{payload_json:string;expires_at:string}>();
  if (!row) return {ok:false};
  const preview = buildApprovalCardText({ ...card, summary: 'Storefront until ' + row.expires_at + ' UTC\n' + row.payload_json });
  if (preview.length > 4000) return {ok:false};
  return callTelegramApi(env, 'sendMessage', {
    chat_id: chatId,
    text: preview,
    disable_web_page_preview: true,
    reply_markup: {
      inline_keyboard: [
        [
          { text: 'Approve', callback_data: `approve:${card.id}` },
          { text: 'Reject', callback_data: `reject:${card.id}` },
        ],
      ],
    },
  });
}

/** Answers a callback query so Telegram stops the button loading state. */
export async function answerCallbackQuery(
  env: Env,
  callbackQueryId: string,
  text?: string,
): Promise<TelegramCallResult> {
  const payload: Record<string, unknown> = { callback_query_id: callbackQueryId };
  if (text) payload.text = text;
  return callTelegramApi(env, 'answerCallbackQuery', payload);
}

/** Removes the inline buttons from an approval card after a decision. */
export async function clearApprovalButtons(
  env: Env,
  chatId: number | string,
  messageId: number,
): Promise<TelegramCallResult> {
  return callTelegramApi(env, 'editMessageReplyMarkup', {
    chat_id: chatId,
    message_id: messageId,
    reply_markup: { inline_keyboard: [] },
  });
}
