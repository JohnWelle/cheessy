CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  played_at DATE,
  white TEXT NOT NULL,
  black TEXT NOT NULL,
  result TEXT NOT NULL DEFAULT '*',
  eco TEXT NOT NULL DEFAULT '',
  opening TEXT NOT NULL DEFAULT '',
  time_control TEXT NOT NULL DEFAULT '',
  pgn TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS games_played_at_idx ON games (played_at DESC);
CREATE INDEX IF NOT EXISTS games_opening_idx ON games (opening);
CREATE INDEX IF NOT EXISTS games_eco_idx ON games (eco);
CREATE INDEX IF NOT EXISTS games_white_idx ON games (white);
CREATE INDEX IF NOT EXISTS games_black_idx ON games (black);

CREATE TABLE IF NOT EXISTS annotations (
  id TEXT PRIMARY KEY,
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  ply INTEGER,
  text TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS annotations_game_id_idx ON annotations (game_id);
