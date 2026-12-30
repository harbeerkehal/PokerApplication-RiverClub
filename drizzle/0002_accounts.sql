CREATE TABLE accounts (
  person TEXT PRIMARY KEY, username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  salt TEXT NOT NULL, verifier TEXT NOT NULL, visible INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE sessions (
  digest TEXT PRIMARY KEY,
  person TEXT NOT NULL REFERENCES accounts(person) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX sessions_owner ON sessions(person);
CREATE INDEX sessions_expire ON sessions(expires);
CREATE TABLE throttles (
  bucket TEXT PRIMARY KEY, until_ms INTEGER NOT NULL, attempts INTEGER NOT NULL
);
CREATE INDEX throttle_expire ON throttles(until_ms);
CREATE TABLE presence (
  person TEXT PRIMARY KEY REFERENCES accounts(person) ON DELETE CASCADE,
  room TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE, seen INTEGER NOT NULL
);
CREATE INDEX presence_room ON presence(room);
CREATE TABLE converted_guests (person TEXT PRIMARY KEY);
