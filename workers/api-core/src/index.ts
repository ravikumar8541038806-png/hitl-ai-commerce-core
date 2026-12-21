// hitl-api-core Worker entry point: HTTP routes and the Watchdog Radar cron.

import {experiments,insights} from './evaluation';
import {evaluate} from '../../../core/research';
import {services} from './services';
import {preparePost,briefing} from './distribution';
import {attribution} from './offers';
import type { Env } from './env';
import { handleDeals } from './handlers/deals';
import { handleDecideApproval, handleListApprovals } from './handlers/approvals';
import { executeScan, handleRunDealArbitrage } from './handlers/deal-arbitrage';
import { handleHealth } from './handlers/health';
import {
  handleAgentAction,
  handleCreateLedgerEntry,
  handleGetLedger,
  handleListDeadLetters,
  handleListOrders,
} from './handlers/hq';
import { handleCreateOrder } from './handlers/orders';
import { handleTelegramWebhook } from './handlers/telegram-webhook';
import { handlePublicTelegram } from './handlers/public-telegram';
import {missionReport} from './missions';
import { errorJson, json, readJsonBody, requireAdmin, rateLimited, methodNotAllowed, preflightResponse } from './http';
import { tick } from './orchestrator';

const DECIDE_PATH = /^\/api\/hq\/approvals\/([^/]+)\/decide$/;

function safeDecode(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

async function handleRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') return preflightResponse();

  let path = url.pathname;
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1);

  try {
    if (path === '/') {
      if (method !== 'GET') return methodNotAllowed(['GET']);
      return json({
        service: 'hitl-ai-commerce-core',
        status: 'ok',
        message: 'API is running. Use one of the routes below.',
        routes: {
          health: 'GET /api/health',
          deals: 'GET /api/deals',
          orders: 'POST /api/orders',
          admin: 'GET /api/hq/approvals (needs X-Admin-Secret header)',
        },
      });
    }

    if (path.startsWith('/api/hq/')) {
      if (await rateLimited(request,env,'hq')) return errorJson('Try again later.',429);
      const denied = requireAdmin(request,env);
      if (denied) return denied;
    }
    if (path === '/api/health') return method === 'GET' ? json({status:'ok'}) : methodNotAllowed(['GET']);
    if (path === '/api/hq/missions') return method === 'GET' ? json(await missionReport(env)) : methodNotAllowed(['GET']);
    if (path === '/api/hq/health') {
      if (method !== 'GET') return methodNotAllowed(['GET']);
      return await handleHealth(env);
    }

    if (['/api/hq/quotes','/api/hq/products','/api/hq/fulfillment'].includes(path)) return await services(env,request,path);
    if (path === '/api/hq/experiments') return await experiments(env,request);
    if (path === '/api/hq/insights' && method==='GET') return await insights(env);
    if (path === '/api/hq/research' && method==='POST') {
      const body=await readJsonBody<{engine:Parameters<typeof evaluate>[0];observations:Parameters<typeof evaluate>[1]}>(request);
      if (!body.ok) return errorJson('Invalid evidence.',400);
      try { return json(evaluate(body.data.engine,body.data.observations)); }
      catch { return errorJson('Evidence requires attributed, dated, licensed aggregate observations.',400); }
    }
    if (path === '/api/hq/posts' && method==='POST') return await preparePost(env,request);
    if (path === '/api/hq/briefing' && method==='GET') return await briefing(env);
    if (path === '/api/views' || path === '/api/clicks' || path === '/api/hq/commissions') {
      if (!path.startsWith('/api/hq/') && await rateLimited(request,env,'click')) return errorJson('Try again later.',429);
      return await attribution(request,env,path);
    }

    if (path === '/api/deals') {
      if (method !== 'GET') return methodNotAllowed(['GET']);
      return await handleDeals(url, env);
    }

    if (path === '/api/orders') {
      if (method !== 'POST') return methodNotAllowed(['POST']);
      if (await rateLimited(request,env,'order')) return errorJson('Try again later.',429);
      return await handleCreateOrder(request, env);
    }

    if (path === '/api/hq/approvals') {
      if (method !== 'GET') return methodNotAllowed(['GET']);
      return await handleListApprovals(request, env, url);
    }

    const decideMatch = path.match(DECIDE_PATH);
    if (decideMatch) {
      if (method !== 'POST') return methodNotAllowed(['POST']);
      const id = safeDecode(decideMatch[1]);
      if (id === null || id.length === 0) return errorJson('Invalid approval id.', 400);
      return await handleDecideApproval(request, env, id);
    }

    if (path === '/api/hq/orders') {
      if (method !== 'GET') return methodNotAllowed(['GET']);
      return await handleListOrders(request, env, url);
    }

    if (path === '/api/hq/dead-letters') {
      if (method !== 'GET') return methodNotAllowed(['GET']);
      return await handleListDeadLetters(request, env, url);
    }

    if (path === '/api/hq/ledger') {
      if (method === 'GET') return await handleGetLedger(request, env, url);
      if (method === 'POST') return await handleCreateLedgerEntry(request, env);
      return methodNotAllowed(['GET', 'POST']);
    }

    if (path === '/api/hq/agents/deal-arbitrage/run') {
      if (method !== 'POST') return methodNotAllowed(['POST']);
      return await handleRunDealArbitrage(request, env);
    }

    const agentMatch = path.match(/^\/api\/hq\/agents\/([^/]+)\/(reset|pause)$/);
    if (agentMatch) {
      if (method !== 'POST') return methodNotAllowed(['POST']);
      const agentId = safeDecode(agentMatch[1]);
      if (agentId === null || agentId.length === 0) return errorJson('Invalid agent id.', 400);
      return await handleAgentAction(request, env, agentId, agentMatch[2] as 'reset' | 'pause');
    }

    if (path === '/api/webhooks/telegram-public') {
      if (method !== 'POST') return methodNotAllowed(['POST']);
      return await handlePublicTelegram(request, env);
    }

    if (path === '/api/webhooks/telegram') {
      if (method !== 'POST') return methodNotAllowed(['POST']);
      return await handleTelegramWebhook(request, env);
    }

    return errorJson('Not found.', 404);
  } catch (error) {
    console.error('Request failed');
    return errorJson('Internal server error.', 500);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('origin');
    const url = new URL(request.url);
    const allowed = url.pathname.startsWith('/api/hq/') ? env.HQ_ORIGIN : env.PUBLIC_ORIGIN;
    if (origin && origin !== url.origin && origin !== allowed) return errorJson('Origin denied.',403);
    const response = await handleRequest(request, env);
    if (origin) response.headers.set('access-control-allow-origin', origin);
    response.headers.set('vary','Origin');
    return response;
  },

  async scheduled(
    _controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<void> {
    const run = tick(env,task=>executeScan(env,task))
      .then((result) => {
        console.log(JSON.stringify({ event: 'watchdog_radar', ...result }));
      })
      .catch((error: unknown) => {
        console.error('Watchdog run failed');
      });
    ctx.waitUntil(run);
  },
};
