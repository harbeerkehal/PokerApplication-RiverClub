CREATE TABLE player_blocks (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,
  target TEXT NOT NULL,
  label TEXT NOT NULL,
  UNIQUE(owner,target),
  CHECK(owner<>target)
);
CREATE INDEX blocks_incoming ON player_blocks(target,owner);
CREATE TABLE player_reports (
  id TEXT PRIMARY KEY,
  created INTEGER NOT NULL,
  reporter TEXT NOT NULL,
  target TEXT NOT NULL,
  label TEXT NOT NULL,
  room TEXT,
  hand INTEGER,
  reason TEXT NOT NULL,
  details TEXT NOT NULL,
  reviewed INTEGER NOT NULL DEFAULT 0,
  CHECK(reporter<>target)
);
CREATE INDEX reports_queue ON player_reports(reviewed,created);
CREATE INDEX recent_reports ON player_reports(reporter,target,created);
CREATE VIEW moderation_inbox AS
  SELECT r.id,datetime(r.created/1000,'unixepoch') AS reported_utc,
    r.label,a.username AS reported_account,r.room,r.hand,r.reason,r.details
  FROM player_reports r LEFT JOIN accounts a ON a.person=r.target
  WHERE r.reviewed=0 ORDER BY r.created DESC;
