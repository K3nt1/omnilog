-- v1.2 : « Changer de type » sur la fiche (Ne Zha déplacé à tort dans Animes → remis dans Films).
-- Choix retenu par compte : cette fiche TMDB (film ou série) n'est pas un anime pour toi ; l'import, « Ranger mes animes »
-- et l'ajout depuis la recherche ne la rangent plus dans Animes. Retiré si tu la redéplaces toi-même dans Animes.
CREATE TABLE anime_optouts (
  user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  tmdb_type  TEXT NOT NULL CHECK (tmdb_type IN ('movie', 'tv')),
  tmdb_id    INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (user_id, tmdb_type, tmdb_id)
) WITHOUT ROWID;
