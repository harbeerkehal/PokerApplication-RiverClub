CREATE TABLE poker_clubs (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  owner TEXT NOT NULL,
  invite TEXT UNIQUE NOT NULL
);
CREATE TABLE club_members (
  club TEXT NOT NULL REFERENCES poker_clubs(id) ON DELETE CASCADE,
  person TEXT NOT NULL,
  nickname TEXT NOT NULL COLLATE NOCASE,
  PRIMARY KEY(club,person),
  UNIQUE(club,nickname)
);
CREATE INDEX memberships ON club_members(person);
CREATE TABLE club_nights (
  id TEXT PRIMARY KEY,
  club TEXT NOT NULL REFERENCES poker_clubs(id) ON DELETE CASCADE,
  room TEXT NOT NULL,
  opened INTEGER NOT NULL
);
CREATE INDEX club_calendar ON club_nights(club,opened);
CREATE TABLE night_scores (
  night TEXT NOT NULL REFERENCES club_nights(id) ON DELETE CASCADE,
  person TEXT NOT NULL,
  hands INTEGER NOT NULL, wins INTEGER NOT NULL, net INTEGER NOT NULL,
  biggest INTEGER NOT NULL, titles INTEGER NOT NULL,
  PRIMARY KEY(night,person)
);
CREATE TABLE poker_friends (
  id TEXT PRIMARY KEY,
  sender TEXT NOT NULL, recipient TEXT NOT NULL,
  sender_name TEXT NOT NULL, recipient_name TEXT NOT NULL,
  accepted INTEGER NOT NULL DEFAULT 0,
  UNIQUE(sender,recipient)
);
CREATE INDEX friends_received ON poker_friends(recipient);
CREATE TABLE club_invites (
  club TEXT NOT NULL REFERENCES poker_clubs(id) ON DELETE CASCADE,
  recipient TEXT NOT NULL,
  PRIMARY KEY(club,recipient)
);
CREATE INDEX inbox ON club_invites(recipient);
