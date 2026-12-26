-- « Joué sur » (0042) : les listes gardées en cache (filtre « Joué sur » de la bibliothèque) sont invalidées
-- quand la liste d'un jeu change, comme pour « Je l'ai sur » (0022).
CREATE TRIGGER trg_version_played_on_insert AFTER INSERT ON game_played_on
BEGIN
  UPDATE users SET library_version = library_version + 1 WHERE id = (SELECT user_id FROM library_entries WHERE id = NEW.entry_id);
END;

CREATE TRIGGER trg_version_played_on_delete AFTER DELETE ON game_played_on
BEGIN
  UPDATE users SET library_version = library_version + 1 WHERE id = (SELECT user_id FROM library_entries WHERE id = OLD.entry_id);
END;
