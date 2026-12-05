-- Commentaires et petits mots (v0.15, PR 3).
--   review_comments : commentaires sous une critique (ligne du journal ou critique de saison), par son auteur et ses amis.
--   list_notes      : « petit mot » d'un ami sur une œuvre de ta watchlist, de ton backlog, de tes envies ou en cours (un par ami et par œuvre).
-- Supprimer la critique, l'œuvre ou un compte supprime ce qui s'y rattache.
-- Les déclencheurs renouvellent le cache des critiques de l'auteur (nombre de commentaires affiché).
-- Coût : deux tables vides et leurs index, sans toucher aux tables existantes.

CREATE TABLE review_comments (
  id                INTEGER PRIMARY KEY,
  log_id            INTEGER REFERENCES progress_log (id) ON DELETE CASCADE,
  season_review_id  INTEGER REFERENCES season_reviews (id) ON DELETE CASCADE,
  author_id         INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  body              TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK ((log_id IS NULL) <> (season_review_id IS NULL))
);

CREATE INDEX idx_review_comments_log ON review_comments (log_id, id) WHERE log_id IS NOT NULL;
CREATE INDEX idx_review_comments_season ON review_comments (season_review_id, id) WHERE season_review_id IS NOT NULL;
CREATE INDEX idx_review_comments_author ON review_comments (author_id, created_at);

CREATE TRIGGER trg_version_comment_add AFTER INSERT ON review_comments
BEGIN
  UPDATE users SET journal_version = journal_version + 1
  WHERE id = (SELECT l.user_id FROM library_entries l
              WHERE l.id = COALESCE((SELECT entry_id FROM progress_log WHERE id = NEW.log_id),
                                    (SELECT entry_id FROM season_reviews WHERE id = NEW.season_review_id)));
END;

CREATE TRIGGER trg_version_comment_delete AFTER DELETE ON review_comments
BEGIN
  UPDATE users SET journal_version = journal_version + 1
  WHERE id = (SELECT l.user_id FROM library_entries l
              WHERE l.id = COALESCE((SELECT entry_id FROM progress_log WHERE id = OLD.log_id),
                                    (SELECT entry_id FROM season_reviews WHERE id = OLD.season_review_id)));
END;

CREATE TABLE list_notes (
  id          INTEGER PRIMARY KEY,
  entry_id    INTEGER NOT NULL REFERENCES library_entries (id) ON DELETE CASCADE,
  author_id   INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  body        TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 500),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (entry_id, author_id)
);

CREATE INDEX idx_list_notes_author ON list_notes (author_id);
