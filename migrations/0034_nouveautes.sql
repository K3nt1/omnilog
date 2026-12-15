-- v1.0 : popup « Nouveautés » après chaque déploiement. Dernière version dont l'utilisateur a vu les nouveautés
-- (NULL : aucune, il verra celles de la version en cours à sa prochaine visite).
ALTER TABLE users ADD COLUMN seen_version TEXT;
