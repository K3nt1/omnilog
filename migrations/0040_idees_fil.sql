-- v1.1 : fil de réponses sous chaque idée / réclamation, entre son auteur et l'administrateur.
--   feedback_messages : les réponses, dans l'ordre (le message de départ reste feedback.message) ;
--     from_admin = 1 : réponse de l'administrateur (signée « Admin ») ; user_id NULL : compte supprimé.
--   feedback.last_admin_at / last_author_at : dernière réponse de chaque côté ;
--   feedback.author_seen_at / admin_seen_at : dernière lecture du fil (pastilles, « Nouveau »).
-- Les mots de réponse déjà écrits (feedback.reply) deviennent le premier message de l'administrateur, déjà lus.
CREATE TABLE feedback_messages (
  id          INTEGER PRIMARY KEY,
  feedback_id INTEGER NOT NULL REFERENCES feedback (id) ON DELETE CASCADE,
  user_id     INTEGER REFERENCES users (id) ON DELETE SET NULL,
  from_admin  INTEGER NOT NULL DEFAULT 0 CHECK (from_admin IN (0, 1)),
  body        TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 1000),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_feedback_messages ON feedback_messages (feedback_id, created_at);
CREATE INDEX idx_feedback_messages_user ON feedback_messages (user_id, created_at);

ALTER TABLE feedback ADD COLUMN last_admin_at TEXT;
ALTER TABLE feedback ADD COLUMN last_author_at TEXT;
ALTER TABLE feedback ADD COLUMN author_seen_at TEXT;
ALTER TABLE feedback ADD COLUMN admin_seen_at TEXT;

INSERT INTO feedback_messages (feedback_id, user_id, from_admin, body, created_at)
  SELECT id, NULL, 1, substr(trim(reply), 1, 1000), COALESCE(updated_at, created_at) FROM feedback WHERE reply IS NOT NULL AND trim(reply) <> '';
UPDATE feedback SET last_admin_at = COALESCE(updated_at, created_at), author_seen_at = COALESCE(updated_at, created_at)
  WHERE reply IS NOT NULL AND trim(reply) <> '';
UPDATE feedback SET admin_seen_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
