import { normalizePriceFeed } from '../04_deal_arbitrage';
export function inspectFeed(raw:unknown) {
  const feed = normalizePriceFeed(raw);
  if (feed.rejected.some(r=>r.index<0) || feed.items.length>50 ||
      (feed.rejected.length && !feed.items.length)) return null;
  return feed;
}
