ALTER TABLE personal_replays ADD COLUMN share_id TEXT;
CREATE UNIQUE INDEX replay_links ON personal_replays(share_id) WHERE share_id IS NOT NULL;
CREATE TABLE player_avatars (
  person TEXT PRIMARY KEY,
  avatar TEXT NOT NULL
) WITHOUT ROWID;
