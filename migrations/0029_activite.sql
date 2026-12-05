-- Activité des amis (v0.15, PR 2b) : savoir quelles œuvres sont arrivées par un import, pour ne pas inonder
-- l'activité de tes amis (« Léa a ajouté 800 films ») quand quelqu'un importe sa liste.
--   library_entries.imported : 1 = créée par un import (MyAnimeList, AniList, Letterboxd, JustWatch, Backloggd, LoCG).
-- Les entrées existantes sont estimées : créées en même temps qu'un lien d'import, ou au milieu d'une rafale
-- (au moins 5 œuvres ajoutées la même minute par le même compte). Le journal importé se reconnaît déjà (external_ref).
-- Coût : une colonne ajoutée sans réécrire la table, puis une mise à jour des entrées concernées.

ALTER TABLE library_entries ADD COLUMN imported INTEGER NOT NULL DEFAULT 0 CHECK (imported IN (0, 1));

UPDATE library_entries SET imported = 1
WHERE id IN (
  SELECT l.id FROM import_links il JOIN library_entries l ON l.media_id = il.media_id
  WHERE abs(julianday(il.created_at) - julianday(l.created_at)) < 0.002
  UNION
  SELECT l.id FROM library_entries l
  JOIN (SELECT user_id, substr(created_at, 1, 16) AS minute FROM library_entries GROUP BY user_id, minute HAVING COUNT(*) >= 5) b
    ON b.user_id = l.user_id AND b.minute = substr(l.created_at, 1, 16)
);
