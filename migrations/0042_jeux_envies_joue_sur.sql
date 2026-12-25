-- v1.3 : jeux.
--   library_entries.wishlisted : « Aussi dans mes envies », cochable quel que soit le statut (une démo jouée sans
--     acheter le jeu : « Joué » + envies). Le statut « Envies » seul (jeu prévu, pas encore à soi) ne change pas.
--   game_played_on : plateformes où le jeu a été joué (« Joué sur »), à côté de « Je l'ai sur » (game_ownership).
ALTER TABLE library_entries ADD COLUMN wishlisted INTEGER NOT NULL DEFAULT 0 CHECK (wishlisted IN (0, 1));

CREATE TABLE game_played_on (
  entry_id   INTEGER NOT NULL REFERENCES library_entries (id) ON DELETE CASCADE,
  platform   TEXT NOT NULL CHECK (length(platform) BETWEEN 1 AND 60),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (entry_id, platform)
) WITHOUT ROWID;

-- La bibliothèque change aussi quand « Aussi dans mes envies » change (compteurs, rangées, listes des amis).
DROP TRIGGER trg_version_library_update;
CREATE TRIGGER trg_version_library_update
AFTER UPDATE OF media_id, media_type, status, substatus, is_favorite, rating, review, completed_at, created_at, follows_series, mastered,
  drawn_at, custom_poster_url, custom_backdrop_url, wishlisted
ON library_entries
BEGIN
  UPDATE users SET library_version = library_version + 1 WHERE id = NEW.user_id;
END;
