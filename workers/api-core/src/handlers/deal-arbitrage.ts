// POST /api/hq/agents/deal-arbitrage/run — manual trigger for 04_deal_arbitrage.
// Protected by ADMIN_AUTH_SECRET. Runs the agent against DEAL_FEED_URL when set,
// or the bundled sample feed when it is empty.

import {
  FeedLoadError,
  createDealArbitrageAgent,
  loadDealFeed,
} from '../adapters/deal-arbitrage';
import type { Env } from '../env';
import { errorJson, json, requireAdmin } from '../http';

export async function handleRunDealArbitrage(request: Request, env: Env): Promise<Response> {
  const denied = requireAdmin(request, env);
  if (denied) return denied;

  let loaded;
  try {
    loaded = await loadDealFeed(env);
  } catch (error) {
    if (error instanceof FeedLoadError) return errorJson(error.message, 502);
    throw error;
  }

  const agent = createDealArbitrageAgent(env);
  const result = await agent.run(loaded.feed);

  return json({
    feed: { source: loaded.source, url: loaded.feed_url },
    result,
  });
}
