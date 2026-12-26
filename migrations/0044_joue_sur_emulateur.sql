-- « Joué sur » (0042) : une partie peut aussi être émulée, comme dans « Je l'ai sur » (console émulée, appareil, émulateur).
-- La table est recréée (clé primaire différente) ; les lignes existantes deviennent des parties sur la console elle-même.
CREATE TABLE game_played_on_new (
  id         INTEGER PRIMARY KEY,
  entry_id   INTEGER NOT NULL REFERENCES library_entries (id) ON DELETE CASCADE,
  platform   TEXT NOT NULL CHECK (length(platform) BETWEEN 1 AND 60),
  emulated   INTEGER NOT NULL DEFAULT 0 CHECK (emulated IN (0, 1)),
  device     TEXT CHECK (device IS NULL OR length(device) BETWEEN 1 AND 40),
  emulator   TEXT CHECK (emulator IS NULL OR length(emulator) BETWEEN 1 AND 60),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT INTO game_played_on_new (entry_id, platform, created_at) SELECT entry_id, platform, created_at FROM game_played_on;

-- Supprime aussi les déclencheurs de 0043, recréés plus bas.
DROP TABLE game_played_on;
ALTER TABLE game_played_on_new RENAME TO game_played_on;

CREATE UNIQUE INDEX idx_played_on_unique ON game_played_on (entry_id, platform COLLATE NOCASE, emulated, COALESCE(device, ''), COALESCE(emulator, ''));

CREATE TRIGGER trg_version_played_on_insert AFTER INSERT ON game_played_on
BEGIN
  UPDATE users SET library_version = library_version + 1 WHERE id = (SELECT user_id FROM library_entries WHERE id = NEW.entry_id);
END;

CREATE TRIGGER trg_version_played_on_delete AFTER DELETE ON game_played_on
BEGIN
  UPDATE users SET library_version = library_version + 1 WHERE id = (SELECT user_id FROM library_entries WHERE id = OLD.entry_id);
END;
