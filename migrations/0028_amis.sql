-- Amis (v0.15, PR 2a) : demandes d'amis, réglages de partage, œuvres masquées, top 3 par type.
--   friendships          : une ligne par paire (qui a demandé, à qui) ; 'pending' (en attente) ou 'accepted' (amis,
--                          dans les deux sens). Refuser ou retirer un ami supprime la ligne.
--   users.privacy_json   : ce que tes amis voient ; absent = tout (activité, calendrier, bibliothèque, watchlist et
--                          backlog, envies, notes, critiques, bilan, focus).
--   library_entries.hidden_from_friends : une œuvre visible de toi seul, partout.
--   user_tops            : ton top 3 par type (les entrées de ta bibliothèque) ; le top 1 est visible de tous les comptes,
--                          le top 3 de tes amis.
-- Coût : deux tables vides, deux colonnes ajoutées sans réécrire les tables, et les déclencheurs de version.

CREATE TABLE friendships (
  requester_id  INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  addressee_id  INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted')),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  accepted_at   TEXT,
  PRIMARY KEY (requester_id, addressee_id),
  CHECK (requester_id <> addressee_id)
) WITHOUT ROWID;
CREATE INDEX idx_friendships_addressee ON friendships (addressee_id, status);

ALTER TABLE users ADD COLUMN privacy_json TEXT;

ALTER TABLE library_entries ADD COLUMN hidden_from_friends INTEGER NOT NULL DEFAULT 0 CHECK (hidden_from_friends IN (0, 1));

-- Masquer / montrer une œuvre : les vues de tes amis gardées en cache (bibliothèque, calendrier, bilan) se renouvellent.
CREATE TRIGGER trg_version_library_hidden AFTER UPDATE OF hidden_from_friends ON library_entries
BEGIN
  UPDATE users SET library_version = library_version + 1, journal_version = journal_version + 1 WHERE id = NEW.user_id;
END;

CREATE TABLE user_tops (
  user_id     INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  media_type  TEXT NOT NULL CHECK (media_type IN ('movie', 'tv', 'anime', 'manga', 'game', 'comic')),
  rank        INTEGER NOT NULL CHECK (rank BETWEEN 1 AND 3),
  entry_id    INTEGER NOT NULL UNIQUE REFERENCES library_entries (id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, media_type, rank)
) WITHOUT ROWID;
