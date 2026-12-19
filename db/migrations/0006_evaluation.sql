CREATE TABLE experiments (
 id TEXT PRIMARY KEY, hypothesis TEXT NOT NULL, metric TEXT NOT NULL CHECK(metric='CTR'),
 baseline TEXT NOT NULL REFERENCES offer_versions(id), variant TEXT NOT NULL REFERENCES offer_versions(id),
 starts INTEGER NOT NULL, ends INTEGER NOT NULL, minimum INTEGER NOT NULL,
 CHECK(starts<ends AND baseline<>variant AND minimum>=30)
);
CREATE INDEX click_visit ON click_events(offer,visit,created_at);
CREATE INDEX impressions_seen ON impressions(seen);
CREATE INDEX commissions_click ON commissions(click);
