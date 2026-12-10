-- Thème de chaque page et animations (v0.16, PR 1).
--   users.themes_json : le thème choisi page par page, ex. {"films":"jour","amis":"nuit"} ; une page absente suit le système.
--   users.animations  : 0 = animations coupées (Réglages), 1 = animations (sauf si le système demande moins de mouvement).
-- Coût : deux colonnes ajoutées, sans réécrire la table.

ALTER TABLE users ADD COLUMN themes_json TEXT;
ALTER TABLE users ADD COLUMN animations INTEGER NOT NULL DEFAULT 1 CHECK (animations IN (0, 1));
