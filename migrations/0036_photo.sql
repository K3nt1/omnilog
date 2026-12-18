-- v1.1 : photo de profil. Une petite image carrée (256 px, WebP ou JPEG, quelques dizaines de Ko) gardée dans D1 :
-- pas besoin d'un stockage de fichiers pour quelques comptes. users.avatar_version change à chaque nouvelle photo
-- (adresse de l'image versionnée, mise en cache longtemps par le navigateur) ; NULL : pas de photo, l'initiale s'affiche.
CREATE TABLE avatars (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  mime TEXT NOT NULL CHECK (mime IN ('image/webp', 'image/jpeg')),
  data TEXT NOT NULL CHECK (length(data) <= 200000),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
ALTER TABLE users ADD COLUMN avatar_version INTEGER;
