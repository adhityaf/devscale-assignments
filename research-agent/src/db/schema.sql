CREATE TABLE IF NOT EXISTS abstractions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  original_text TEXT,
  background TEXT,
  objective TEXT,
  methodology TEXT,
  results TEXT,
  conclusion TEXT,
  keywords TEXT,
  deleted_at TEXT,
  deleted_by TEXT
);
