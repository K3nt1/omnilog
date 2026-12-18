-- v1.1 : films d'animation japonais (Your Name, les Ghibli…) reliés à leur entrée MyAnimeList, pour que l'import
-- (JustWatch, Letterboxd) et « Ranger mes animes » les mettent dans Animes. Mêmes données et même mise à jour
-- hebdomadaire que anime_episode_map (migration 0037).
CREATE TABLE anime_movie_map (
  tmdb_id INTEGER NOT NULL,
  mal_id INTEGER NOT NULL,
  PRIMARY KEY (tmdb_id, mal_id)
);
-- Sens inverse de la correspondance des épisodes : fiche TMDB d'une série → ses entrées MAL.
CREATE INDEX anime_episode_map_tmdb ON anime_episode_map (tmdb_id, tmdb_season, tmdb_from);
