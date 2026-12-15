-- v1.0 : critiques « spoiler ». Un ami qui n'en est pas encore là (même épisode, chapitre, tome ou saison que l'auteur
-- au moment de la critique ; œuvre terminée pour un film, un jeu ou une critique de fin) voit d'abord une alerte.
-- La position de l'auteur est déjà dans la ligne du journal (saison, épisode, chapitre, tome) ou la critique de saison.

ALTER TABLE progress_log ADD COLUMN review_spoiler INTEGER NOT NULL DEFAULT 0 CHECK (review_spoiler IN (0, 1));
ALTER TABLE season_reviews ADD COLUMN review_spoiler INTEGER NOT NULL DEFAULT 0 CHECK (review_spoiler IN (0, 1));
