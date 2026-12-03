-- Correctif : remplacer le focus d'un type (« Focus » sur une autre œuvre, tirage au sort, film suivant d'une saga)
-- modifie la ligne existante (INSERT … ON CONFLICT DO UPDATE) ; seuls l'ajout et la suppression faisaient changer la
-- version de la bibliothèque. Les pages gardées en cache (page du type, Aujourd'hui, listes) montraient donc encore
-- l'ancien focus jusqu'à une heure. Ce déclencheur fait aussi changer la version quand le focus est remplacé.
-- Coût : un déclencheur ; aucune ligne lue ni réécrite.

CREATE TRIGGER trg_version_focus_update AFTER UPDATE ON focus
BEGIN
  UPDATE users SET library_version = library_version + 1 WHERE id = NEW.user_id;
END;
