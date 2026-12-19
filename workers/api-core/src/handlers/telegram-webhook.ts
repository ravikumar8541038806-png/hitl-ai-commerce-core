// POST /api/webhooks/telegram — Telegram bot commands and inline button callbacks.
// Only the owner chat (TELEGRAM_CHAT_ID) can run commands or decide approvals.

import {
  buildWatchdogSummary,
  formatHealthSummaryForTelegram,
} from '../../../../agents/06_watchdog_radar';
import { countDeadLetters, decideApproval, fixAgent, listAgentHealth, setAgentKilled } from '../db';
import type { Env } from '../env';
import { errorJson, json, readJsonBody, timingSafeEqual } from '../http';
import {
  answerCallbackQuery,
  clearApprovalButtons,
  sendTelegramMessage,
} from '../telegram';

interface TelegramChat {
  type?: string;
  id: number;
}

interface TelegramUser {
  id: number;
}

interface TelegramMessage {
  message_id?: number;
  chat?: TelegramChat;
  from?: TelegramUser;
  text?: string;
}

interface TelegramCallbackQuery {
  id: string;
  from?: TelegramUser;
  message?: {
    message_id?: number;
    chat?: TelegramChat;
    text?: string;
  };
  data?: string;
}

interface TelegramUpdate {
  update_id?: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

const AGENT_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const CALLBACK_PATTERN = /^(approve|reject):([a-zA-Z0-9_-]{1,48})$/;

function isOwnerChat(env: Env, chatId: number | string | undefined): boolean {
  const owner = env.TELEGRAM_CHAT_ID?.trim();
  if (!owner || chatId === undefined) return false;
  return String(chatId) === owner;
}

function buildVaultText(env: Env): string {
  const state = (value: string | undefined): string =>
    value && value.trim().length > 0 ? 'set' : 'missing';
  return [
    'Vault check (values are hidden):',
    `- TELEGRAM_BOT_TOKEN: ${state(env.TELEGRAM_BOT_TOKEN)}`,
    `- TELEGRAM_CHAT_ID: ${state(env.TELEGRAM_CHAT_ID)}`,
    `- TELEGRAM_WEBHOOK_SECRET: ${state(env.TELEGRAM_WEBHOOK_SECRET)}`,
    `- ADMIN_AUTH_SECRET: ${state(env.ADMIN_AUTH_SECRET)}`,
    '',
    'Rules: secrets live only in Worker secrets and local .dev.vars.',
    'Never commit secrets. Never publish secrets on the Public Portal.',
  ].join('\n');
}

const HELP_TEXT = [
  'Commands:',
  '/status - system and agent health',
  '/vault - secret setup check (values hidden)',
  '/kill <agent> - open the agent circuit and mark it RED',
  '/fix <agent> - close the circuit and reset the agent to GREEN',
].join('\n');

async function handleCommand(env: Env, text: string): Promise<void> {
  const match = text.trim().match(/^\/([A-Za-z0-9_]+)(?:@[A-Za-z0-9_]+)?(?:\s+([\s\S]*))?$/);
  if (!match) {
    await sendTelegramMessage(env, HELP_TEXT);
    return;
  }

  const command = match[1].toLowerCase();
  const argument = (match[2] ?? '').trim();

  if (command === 'status') {
    const [agents, deadLetterCount] = await Promise.all([
      listAgentHealth(env.DB),
      countDeadLetters(env.DB),
    ]);
    const summary = buildWatchdogSummary(agents.map(a=>a.agent_id==='06_watchdog_radar'?a:{...a,last_heartbeat:new Date().toISOString()}), deadLetterCount, new Date());
    await sendTelegramMessage(env, formatHealthSummaryForTelegram(summary, agents.map(a => ({...a,last_error:null}))));
    return;
  }

  if (command === 'vault') {
    await sendTelegramMessage(env, buildVaultText(env));
    return;
  }

  if (command === 'kill' || command === 'fix') {
    const agentId = argument.toLowerCase();
    if (!AGENT_ID_PATTERN.test(agentId)) {
      await sendTelegramMessage(
        env,
        `Usage: /${command} <agent_id>. Example: /${command} 01_scout`,
      );
      return;
    }

    const now = new Date().toISOString();
    if (command === 'kill') {
      await setAgentKilled(env.DB, agentId, 'Killed by owner via Telegram /kill', now);
      await sendTelegramMessage(
        env,
        `Agent ${agentId}: killed. Status RED, circuit OPEN. Send /fix ${agentId} to restore it.`,
      );
    } else {
      await fixAgent(env.DB, agentId, now);
      await sendTelegramMessage(
        env,
        `Agent ${agentId}: fixed. Status GREEN, circuit CLOSED, error_count 0.`,
      );
    }
    return;
  }

  await sendTelegramMessage(env, HELP_TEXT);
}

async function handleCallback(env: Env, callback: TelegramCallbackQuery): Promise<void> {
  const chatId = callback.message?.chat?.id ?? callback.from?.id;
  if (!isOwnerChat(env, chatId)) {
    await answerCallbackQuery(env, callback.id, 'Not authorized.');
    return;
  }

  const match = (callback.data ?? '').match(CALLBACK_PATTERN);
  if (!match) {
    await answerCallbackQuery(env, callback.id, 'Unknown action.');
    return;
  }

  const decision: 'APPROVED' | 'REJECTED' = match[1] === 'approve' ? 'APPROVED' : 'REJECTED';
  const id = match[2];
  const result = await decideApproval(env, id, decision, 'TELEGRAM');

  let toast: string;
  if (result.updated && result.item) {
    toast = decision === 'APPROVED'
      ? `Approved: ${result.item.title}`
      : `Rejected: ${result.item.title}`;
  } else if (!result.item) {
    toast = 'Approval item not found.';
  } else {
    toast = `No change. Status ${result.item.status}. Review in HQ.`;
  }

  await answerCallbackQuery(env, callback.id, toast.slice(0, 200));

  if (result.updated && callback.message?.message_id !== undefined && chatId !== undefined) {
    await clearApprovalButtons(env, chatId, callback.message.message_id);
  }
}

export async function handleTelegramWebhook(request: Request, env: Env): Promise<Response> {
  const webhookSecret = env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (!webhookSecret || env.PRIVATE_BOT_ENABLED !== 'true') return errorJson('Unauthorized.',401);
  {
    const provided = request.headers.get('x-telegram-bot-api-secret-token');
    if (!provided || !timingSafeEqual(provided, webhookSecret)) {
      return errorJson('Unauthorized.', 401);
    }
  }

  const body = await readJsonBody<TelegramUpdate>(request, 32_000);
  if (!body.ok) return errorJson(body.error, 400);

  const update = body.data;
  const cb = update.callback_query;
  const chat = (cb?.message ?? update.message)?.chat;
  const sender = (cb ?? update.message)?.from?.id;
  if (typeof chat?.id !== 'number' || chat.id<=0 || chat.type !== 'private' || !Number.isSafeInteger(sender) || !sender ||
      sender !== chat.id || String(sender) !== env.TELEGRAM_OWNER_ID || !isOwnerChat(env,chat.id))
    return errorJson('Forbidden.',403);
  if (!Number.isSafeInteger(update.update_id) || (update.update_id ?? -1) < 0 ||
      Boolean(cb) === Boolean(update.message) ||
      (cb ? typeof cb.id !== 'string' || !cb.id || cb.id.length > 128 ||
        typeof cb.data !== 'string' || !CALLBACK_PATTERN.test(cb.data) || !Number.isSafeInteger(cb.message?.message_id)
        : typeof update.message?.text !== 'string' || update.message.text.length > 256))
    return errorJson('Invalid event.',400);
  const command = update.message?.text?.match(/^\/([a-z_]+)/i)?.[1]?.toLowerCase();
  const action = cb?.data ?? (command && ['status','kill','fix','vault'].includes(command) ? command : 'help');
  const event = await env.DB.prepare('INSERT OR IGNORE INTO webhook_events(update_id,callback_id,action) VALUES (?,?,?)')
    .bind(update.update_id,cb?.id ?? null,action).run();
  if (!event.meta.changes) return json({ ignored: true });

  if (update.callback_query) {
    await handleCallback(env, update.callback_query);
    return json({ ok: true });
  }

  if (update.message?.text) {
    if (!isOwnerChat(env, update.message.chat?.id)) {
      return json({ ok: true, ignored: true });
    }
    await handleCommand(env, update.message.text);
    return json({ ok: true });
  }

  return json({ ok: true, ignored: true });
}
