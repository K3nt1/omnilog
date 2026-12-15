-- v1.0 : visite guidée des nouveaux comptes. 0 : à montrer à la prochaine ouverture d'Aujourd'hui ; 1 : vue ou passée.
-- Les comptes déjà là ne la voient pas d'eux-mêmes (« Revoir la visite » dans Réglages).
ALTER TABLE users ADD COLUMN tour_seen INTEGER NOT NULL DEFAULT 0 CHECK (tour_seen IN (0, 1));
UPDATE users SET tour_seen = 1;
