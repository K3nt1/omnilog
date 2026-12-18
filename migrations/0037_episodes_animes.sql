-- v1.1 : épisodes des animes via TMDB. Correspondance entre les épisodes d'une entrée MyAnimeList et ceux d'une
-- saison TMDB (données AniBridge mappings, licence MIT), rechargée chaque semaine par .github/workflows/episodes-animes.yml.
-- Épisodes MAL mal_from..mal_to (NULL : jusqu'à la fin) = épisodes TMDB tmdb_from.. de la saison tmdb_season.
-- Une même entrée MAL peut avoir plusieurs lignes (One Piece : 23 saisons TMDB) ; table vide : la fiche passe par Jikan.
CREATE TABLE anime_episode_map (
  mal_id INTEGER NOT NULL,
  tmdb_id INTEGER NOT NULL,
  tmdb_season INTEGER NOT NULL,
  mal_from INTEGER NOT NULL CHECK (mal_from >= 1),
  mal_to INTEGER CHECK (mal_to IS NULL OR mal_to >= mal_from),
  tmdb_from INTEGER NOT NULL CHECK (tmdb_from >= 1),
  PRIMARY KEY (mal_id, tmdb_season, mal_from)
);
