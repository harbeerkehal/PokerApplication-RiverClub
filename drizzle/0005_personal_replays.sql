CREATE TABLE personal_replays (
  person TEXT NOT NULL,
  game TEXT NOT NULL,
  hand INTEGER NOT NULL,
  played INTEGER NOT NULL,
  recording TEXT NOT NULL,
  favorite INTEGER NOT NULL DEFAULT 0 CHECK (favorite IN (0,1)),
  PRIMARY KEY(person,game,hand),
  FOREIGN KEY(person,game,hand) REFERENCES personal_results(person,game,hand) ON DELETE CASCADE
) WITHOUT ROWID;
CREATE INDEX replay_timeline ON personal_replays(person,played DESC,game,hand DESC);
CREATE INDEX replay_favorites ON personal_replays(person,played DESC,game,hand DESC) WHERE favorite=1;
