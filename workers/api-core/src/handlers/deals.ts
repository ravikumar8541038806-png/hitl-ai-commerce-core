// GET /api/deals — published deals for the Public Portal.

import { permittedMerchant, listPublishedDeals } from '../db';
import type { Env } from '../env';
import { errorJson, json } from '../http';

export async function handleDeals(url: URL, env: Env): Promise<Response> {
  const category = url.searchParams.get('category')?.trim() ?? '';
  if (category.length > 64) {
    return errorJson('category must be 64 characters or fewer.', 400);
  }
  if (env.GLOBAL_PAUSE === 'true' || !['test','local'].includes(env.STAGE ?? '') || env.DEALS_ENABLED !== 'true' || env.EXECUTION_ENABLED !== 'true') return json({ deals: [] });
  const deals = await listPublishedDeals(env.DB, category.length > 0 ? category : null);
  return json({ deals: deals.filter(d => d.source_name === env.DEAL_SOURCE && permittedMerchant(env,d.affiliate_url)) });
}
