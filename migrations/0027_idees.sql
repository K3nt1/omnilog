-- Réclamations et idées (v0.15) : envoyées depuis la page /idees, lues et suivies dans /admin.
--   kind   : 'idea' (idée) ou 'problem' (réclamation, quelque chose qui ne marche pas) ;
--   status : 'new' (reçue), 'seen' (vue), 'done' (faite), 'declined' (pas retenue) ;
--   reply  : un mot de l'administrateur, visible par l'auteur sur sa page /idees.
-- Compte supprimé : ses envois restent, sans auteur.
-- Coût : une table vide et deux index ; aucune ligne existante lue ni réécrite.

CREATE TABLE feedback (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER REFERENCES users (id) ON DELETE SET NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('idea', 'problem')),
  title       TEXT NOT NULL,
  message     TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'seen', 'done', 'declined')),
  reply       TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT
);
CREATE INDEX idx_feedback_user ON feedback (user_id, created_at);
CREATE INDEX idx_feedback_status ON feedback (status, created_at);
