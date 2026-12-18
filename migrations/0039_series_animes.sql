-- v1.1 : page Séries — interrupteur « Afficher aussi mes animés » (compteurs, rangées, liste, en ce moment, activité).
ALTER TABLE users ADD COLUMN series_with_anime INTEGER NOT NULL DEFAULT 0 CHECK (series_with_anime IN (0, 1));
