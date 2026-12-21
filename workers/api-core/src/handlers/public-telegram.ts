import type { Env } from '../env';
import { errorJson, json, readJsonBody, timingSafeEqual } from '../http';

const site = 'https://stambhaone.pages.dev';
const channel = 'https://t.me/StambhaOne';
const menu = 'Welcome to StambhaOne. Choose a tool below or use /deals, /compare, /services, /channel or /privacy. Please keep personal and payment details out of chat.';
const replies = new Map([
  ['/start', menu],
  ['/help', menu],
  ['/deals', 'Browse published offers and search by product or category. If none are listed, try /compare. Partner purchases may earn us a commission at no extra cost to you.'],
  ['/compare', 'Enter two prices in the same currency, including tax and delivery. The calculator runs on your device.'],
  ['/services', 'For automation, design or custom orders, send a brief through the website. A person reviews it before quoting. The form takes no payment.'],
  ['/channel', 'Visit our official StambhaOne channel.'],
  ['/privacy', 'Use the website for inquiries. This bot does not need passwords, verification codes or payment information.']
]);

type Update = {
  update_id?: number;
  message?: {
    date?: number;
    chat?: {id?: number; type?: string};
    from?: {id?: number; is_bot?: boolean};
    text?: string;
  };
};

// Short-lived counters share the watchdog cleanup policy, never the private bot's state.
async function claim(db: D1Database, secret: string, user: number, update: number, minute: number) {
  const bytes = new TextEncoder().encode(JSON.stringify([secret, minute, user]));
  const bucket = 'public-chat:' + new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)).join('.');
  const [seen, count] = await db.batch<{hits: number}>([
    db.prepare('INSERT OR IGNORE INTO request_limits(bucket,minute,hits) VALUES(?,?,1)')
      .bind('public-update:' + update, minute),
    db.prepare('INSERT INTO request_limits(bucket,minute,hits) VALUES(?,?,1) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits')
      .bind(bucket, minute)
  ]);
  return seen.meta.changes === 1 && Number(count.results[0]?.hits) <= 10;
}

export async function handlePublicTelegram(request: Request, env: Env): Promise<Response> {
  const secret = env.PUBLIC_BOT_WEBHOOK_SECRET;
  if (env.PUBLIC_BOT_ENABLED !== 'true' || !secret || !/^[A-Za-z0-9_-]{32,256}$/.test(secret) ||
      secret === env.TELEGRAM_WEBHOOK_SECRET || secret === env.ADMIN_AUTH_SECRET) {
    return errorJson('Not found.', 404);
  }
  if (!timingSafeEqual(request.headers.get('X-Telegram-Bot-Api-Secret-Token') ?? '', secret)) {
    return errorJson('Unauthorized.', 401);
  }
  const ignore = () => json({ok: true});
  if (env.GLOBAL_PAUSE === 'true') return ignore();
  const parsed = await readJsonBody<Update>(request, 12000);
  if (!parsed.ok) return errorJson('Invalid update.', 400);
  const {update_id: id, message: msg} = parsed.data;
  const user = msg?.from?.id;
  const now = Math.floor(Date.now() / 1000);
  if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 0 ||
      typeof user !== 'number' || !Number.isSafeInteger(user) || user <= 0 ||
      msg?.from?.is_bot !== false || msg.chat?.type !== 'private' || msg.chat.id !== user ||
      typeof msg.date !== 'number' || !Number.isSafeInteger(msg.date) ||
      now - msg.date > 90 || msg.date > now + 5 || typeof msg.text !== 'string') return ignore();

  const command = msg.text.trim().toLowerCase().replace(/@stambhaonebot$/, '');
  const text = replies.get(command);
  if (!text || !await claim(env.DB, secret, user, id, Math.floor(now / 60))) return ignore();
  const buttons = [
    [{text: 'Browse offers', url: site + '/#deals'}, {text: 'Compare prices', url: site + '/#compare'}],
    [{text: 'Request a quote', url: site + '/#services'}],
    [{text: 'Channel', url: channel}, {text: 'Privacy', url: site + '/legal.html#privacy'}]
  ];
  // Telegram executes the inline response. No bot token, outbound fetch or delivery claim.
  return json({method: 'sendMessage', chat_id: user, text, reply_markup: {inline_keyboard: buttons}});
}
