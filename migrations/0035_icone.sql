-- v1.0 : couleur de l'icône de l'app (onglet du navigateur, app installée), choisie dans Réglages.
ALTER TABLE users ADD COLUMN app_icon TEXT NOT NULL DEFAULT 'sombre' CHECK (app_icon IN ('sombre', 'clair'));
