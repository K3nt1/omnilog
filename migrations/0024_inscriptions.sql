-- Demandes d'accès (v0.15) : envoyées depuis la page publique « Demander un accès » (petit Worker omnilog-demande,
-- hors de Cloudflare Access), acceptées ou refusées dans /admin.
--   status   : 'pending' (en attente), 'approved' (compte créé, email ajouté au groupe Access), 'refused'.
--   notified : l'administrateur a été prévenu (notification envoyée par la tâche programmée).
-- Coût : une table vide et deux index ; aucune ligne existante lue ni réécrite.

CREATE TABLE signup_requests (
  id          INTEGER PRIMARY KEY,
  email       TEXT NOT NULL,
  username    TEXT NOT NULL,
  message     TEXT,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'refused')),
  notified    INTEGER NOT NULL DEFAULT 0 CHECK (notified IN (0, 1)),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  decided_at  TEXT
);
-- Une seule demande en attente par email.
CREATE UNIQUE INDEX idx_signup_pending_email ON signup_requests (email) WHERE status = 'pending';
CREATE INDEX idx_signup_status ON signup_requests (status, created_at);
