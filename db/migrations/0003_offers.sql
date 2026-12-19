CREATE TABLE offer_versions (
 id TEXT PRIMARY KEY, product_key TEXT NOT NULL, observed INTEGER NOT NULL,
 expires INTEGER NOT NULL, currency TEXT NOT NULL, available INTEGER NOT NULL,
 snapshot TEXT NOT NULL, UNIQUE(product_key,observed)
);
CREATE VIEW current_offers AS
 SELECT v.* FROM offer_versions v WHERE v.available=1 AND v.expires>unixepoch()
 AND v.observed>unixepoch()-86400 AND NOT EXISTS (
 SELECT 1 FROM offer_versions newer WHERE newer.product_key=v.product_key AND newer.observed>v.observed);
CREATE TABLE click_events (
 id TEXT PRIMARY KEY, offer TEXT NOT NULL REFERENCES offer_versions(id), created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE commissions (
 reference TEXT NOT NULL, click TEXT NOT NULL REFERENCES click_events(id), minor INTEGER NOT NULL CHECK(minor>0),
 state TEXT CHECK(state IN ('PENDING','CONFIRMED','REVERSED')), evidence TEXT NOT NULL,
 created_at TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(reference,state)
);
