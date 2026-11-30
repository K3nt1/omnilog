-- Comptes (v0.15) : Omnilog n'a plus un seul utilisateur.
--   users.email    : email du compte, tel que Cloudflare Access le donne (en minuscules). Le tien est noté à ta
--                    première connexion (secret OWNER_EMAIL) : il n'apparaît jamais dans le code.
--   users.username : pseudo, unique sans tenir compte des majuscules (le tien : K3nt1).
--   users.is_admin : administrateur (toi).
--   media.added_by : compte qui a ajouté une œuvre à la main ; lui seul (et l'administrateur) peut modifier sa fiche.
--                    Compte supprimé : la colonne se vide (« ajoutée à la main par un compte supprimé »).
--   progress_log   : une ligne importée (external_ref : « bkl:jeu:date:0 », visionnage Letterboxd…) est unique par
--                    entrée de bibliothèque, et non plus pour toute la base : deux comptes qui importent le même jeu
--                    joué le même jour gardent chacun leur session.
--   news           : la clé anti-doublon (unique dans toute la table) commence par le compte (« u1:episode:… ») :
--                    une même nouveauté va à chaque compte qui suit l'œuvre.
-- Coût : trois colonnes et deux index sur users (une ligne), une colonne sur media sans réécriture de la table,
-- les œuvres déjà ajoutées à la main (quelques lignes, qui te sont attribuées), et l'index des lignes importées reconstruit
-- (le journal lu une fois), et les clés des nouveautés réécrites (quelques centaines de lignes au plus).

ALTER TABLE users ADD COLUMN email TEXT;
ALTER TABLE users ADD COLUMN username TEXT;
ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1));

CREATE UNIQUE INDEX idx_users_email ON users (email) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX idx_users_username ON users (lower(username)) WHERE username IS NOT NULL;

UPDATE users SET username = 'K3nt1', display_name = 'K3nt1', is_admin = 1 WHERE id = 1;

ALTER TABLE media ADD COLUMN added_by INTEGER REFERENCES users (id) ON DELETE SET NULL;
UPDATE media SET added_by = 1 WHERE source = 'manual';

DROP INDEX uq_progress_external_ref;
CREATE UNIQUE INDEX uq_progress_external_ref ON progress_log (entry_id, external_ref) WHERE external_ref IS NOT NULL;

UPDATE news SET dedupe_key = 'u' || user_id || ':' || dedupe_key;
