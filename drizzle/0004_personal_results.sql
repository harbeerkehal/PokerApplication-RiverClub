CREATE TABLE personal_results (
  person TEXT NOT NULL,
  game TEXT NOT NULL,
  hand INTEGER NOT NULL,
  played INTEGER NOT NULL,
  solo INTEGER NOT NULL,
  tournament INTEGER NOT NULL,
  net INTEGER NOT NULL,
  payout INTEGER NOT NULL,
  folded INTEGER NOT NULL,
  raises INTEGER NOT NULL,
  actions INTEGER NOT NULL,
  PRIMARY KEY(person,game,hand)
) WITHOUT ROWID;
CREATE INDEX personal_timeline ON personal_results(person,played DESC);
