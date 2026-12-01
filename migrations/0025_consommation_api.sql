-- Consommation des API (v0.15) : appels réels (hors cache) à TMDB, IGDB, MyAnimeList, Comic Vine, MangaDex, AniList,
-- par jour, par compte et par raison (recherche, fiche, import…). Visible dans /admin.
--   api_usage         : détail par jour, gardé 3 mois (la tâche programmée regroupe ensuite par mois puis l'efface) ;
--   api_usage_monthly : totaux par mois, gardés.
--   user_id = 0 : Omnilog lui-même (tâches programmées). Pas de clé étrangère : la consommation d'un compte supprimé
--   reste comptée (« compte supprimé »).
-- Une seule écriture par requête qui a appelé une API (les appels sont comptés en mémoire, puis ajoutés d'un coup).
-- Recherche dans les œuvres ajoutées à la main : un index qui ne contient qu'elles (quelques lignes).
-- Coût : deux tables vides et un petit index ; le catalogue est lu une fois pour construire l'index.

CREATE TABLE api_usage (
  day      TEXT NOT NULL,     -- AAAA-MM-JJ (UTC)
  user_id  INTEGER NOT NULL,
  source   TEXT NOT NULL,
  reason   TEXT NOT NULL,
  calls    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, user_id, source, reason)
) WITHOUT ROWID;

CREATE TABLE api_usage_monthly (
  month    TEXT NOT NULL,     -- AAAA-MM
  user_id  INTEGER NOT NULL,
  source   TEXT NOT NULL,
  reason   TEXT NOT NULL,
  calls    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (month, user_id, source, reason)
) WITHOUT ROWID;

CREATE INDEX idx_media_manual ON media (type, title) WHERE source = 'manual';
