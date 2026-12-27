// Notes de version affichées dans l'app : la popup « Nouveautés » (une fois par compte, à la première ouverture
// après un déploiement) et la page /nouveautes. À compléter dans la PR de chaque release (version de package.json),
// correctifs compris (1.0.1…). Écrites pour les utilisateurs : ce qui change pour eux, pas le détail technique.

export interface ReleaseNotes {
  version: string;
  /** Date de mise en ligne (AAAA-MM-JJ), ajoutée à la release. */
  date?: string;
  /** Une phrase d'introduction, facultative. */
  intro?: string;
  ajouts?: string[];
  ameliorations?: string[];
  correctifs?: string[];
}

/** De la plus récente à la plus ancienne. */
export const RELEASE_NOTES: ReleaseNotes[] = [
  {
    version: "1.3.1",
    correctifs: [
      "Calendrier : quand tu joues plusieurs sessions au même jeu dans la journée, seuls le nombre de sessions et leur durée totale s'affichent, sans « où j'en suis ».",
    ],
  },
  {
    version: "1.3.0",
    date: "2026-12-26",
    intro: "La 1.3 donne une page à chaque épisode et à chaque numéro, et t'aide à trouver quoi voir, lire ou jouer ensuite.",
    ajouts: [
      "Une page pour chaque épisode (séries et animes) et chaque numéro de comic : image, résumé, date, durée (auteurs et personnages pour un comic), ta note et ta critique, celles de tes amis, et ← précédent / suivant →. Touche le titre ou l'image d'un épisode sur la fiche pour l'ouvrir.",
      "« Tu pourrais aussi aimer », en bas de chaque fiche : 5 œuvres du même type à découvrir, dont 2 au plus que tu as déjà. Ajoute les autres d'un clic (« + Watchlist », « + Backlog »…). Pour les comics, ce sont des séries et des arcs proposés par une IA, puis vérifiés sur Comic Vine.",
      "Jeux : « Aussi dans mes envies », à cocher quel que soit le statut (une démo jouée sans avoir acheté le jeu…). Le jeu apparaît alors aussi dans tes Envies.",
      "Jeux : « Joué sur », à côté de « Je l'ai sur » : les plateformes où tu y as joué, même sans l'avoir (chez un ami, sur un émulateur…). Et un filtre « Joué sur » dans la bibliothèque des jeux, comme « Possédé sur ».",
    ],
    ameliorations: [
      "Épisodes et numéros : des étoiles vides s'affichent directement. Touche une note pour cocher l'épisode avec cette note. « ✓ Vu » coche toujours sans noter, et « + Critique » ouvre la critique.",
    ],
  },
  {
    version: "1.2.2",
    date: "2026-12-25",
    correctifs: [
      "Profil : passer de « Bibliothèque » à « Notes et critiques » ne te renvoie plus en haut de la page.",
      "Profil sur téléphone : les tops 3 tiennent dans leur cadre.",
      "Profil sur ordinateur : « En ce moment » s'affiche en rangées de trois, sans défilement sur le côté.",
      "Rappels du jour : plus de bouton « Passer », seulement « ✓ Fait ». Et sur téléphone, la flèche de « Gérer les rappels » reste sur la même ligne.",
      "Bilan : les numéros du classement sont bien centrés dans leur bulle.",
      "Jeux : supprimer une session retire bien sa durée et la session du total, et « Où j'en suis » revient à la session précédente.",
      "Jeux : tu peux ajouter une session même à un jeu joué ou terminé (son statut ne change pas).",
    ],
    ameliorations: [
      "Jeux : corrige le temps de jeu total sans inventer de session (« Modifier le temps total » sur la fiche) ; les sessions suivantes s'y ajoutent.",
      "Jeux : modifier une session ne propose plus que sa date, sa durée et « Où j'en suis ».",
    ],
  },
  {
    version: "1.2.1",
    date: "2026-12-19",
    correctifs: [
      "Calendrier : quand tu vois plusieurs épisodes le même jour, la note du dernier ne s'affiche plus. Tu vois la note de la saison si tu l'as terminée ce jour-là, celle de la série si tu l'as finie, et la note de l'épisode s'il est seul.",
    ],
  },
  {
    version: "1.2.0",
    date: "2026-12-19",
    ajouts: [
      "Fiche d'une œuvre, « ⇄ Mauvaise œuvre ou mauvais type » : déplace-la dans un autre type (un anime qui est en fait un film, une série qui est un anime…). Ton statut, ta note, ta critique, ton ❤ et ton journal suivent, et la fiche équivalente est proposée d'office quand Omnilog la connaît.",
    ],
    correctifs: [
      "Seuls les animes japonais sont rangés automatiquement dans Animes : les animations chinoises (Ne Zha…) ou coréennes restent dans Films et Séries. Et si tu remets une œuvre hors d'Animes, Omnilog s'en souvient.",
    ],
  },
  {
    version: "1.1.0",
    date: "2026-12-18",
    intro: "La 1.1 fait une vraie place aux animes, muscle la recherche et te donne un profil avec ta photo.",
    ajouts: [
      "Un bouton Profil dans la barre du haut : ton profil tel que tes amis le voient, et ses réglages (pseudo, données, session…).",
      "Une photo de profil : choisis une image, recadre-la dans le rond, et elle remplace ton initiale partout dans l'app.",
      "Fiche d'un anime : la liste de ses épisodes, avec titres en français, images et résumés, plus les mentions « Filler » et « Récap ». Coche, note et critique chaque épisode comme pour une série ; les très longs animes (One Piece…) sont rangés en blocs repliables.",
      "Import JustWatch et Letterboxd : les animes (séries et films d'animation japonais) vont directement dans Animes. Une série vue y crée toutes ses saisons, une série à voir seulement la première.",
      "Page Import, « Ranger mes animes » : tes séries et films déjà importés qui sont des animes passent dans Animes, avec ton statut, ta note, ton ❤ et ton journal.",
      "Page Séries : l'interrupteur « Afficher aussi mes animés » les ajoute aux compteurs, aux rangées, à la liste et à l'activité.",
      "Recherche « Séries » : les animes y apparaissent aussi, avec le badge « Animé » (Pokémon se trouve enfin depuis les séries !).",
      "Recherche : les collections de films (« Collection Pokémon ») se déplient, avec « Tout ajouter à voir ».",
      "Recherche : « Autres œuvres avec le mot-clé… » sous les résultats, et « Tu voulais dire… ? » quand tu as fait une faute de frappe.",
      "Fiches des films, séries et animes : les notes IMDb, Rotten Tomatoes et Metacritic, et un lien vers AlloCiné.",
      "Idées et réclamations : un vrai fil de discussion sous chaque envoi. Tu peux répondre à l'admin, et tu es prévenu quand il te répond.",
    ],
    ameliorations: [
      "Recherche : bien plus de résultats (20 films et 20 séries, 25 animes ou mangas, 20 jeux), et « Voir plus » en bas de chaque groupe.",
      "Recherche : « pokémon » ou « pokemon », peu importe les accents.",
      "Ajouter depuis la recherche une série ou un film qui est en fait un anime le range dans Animes.",
    ],
  },
  {
    version: "1.0.1",
    date: "2026-12-17",
    correctifs: [
      "Sur téléphone, la fenêtre « Affiche et image de fond » d'une fiche n'est plus coupée par la barre du bas : ses boutons sont de nouveau visibles.",
      "Page Amis : « Demande envoyée » ne chevauche plus « Membre d'Omnilog ».",
      "Aujourd'hui : « Rappels du jour » se coupe proprement sur téléphone.",
    ],
  },
  {
    version: "1.0.0",
    date: "2026-12-15",
    intro: "Omnilog passe en 1.0 : un tout nouveau look, page par page, et de quoi mieux parler de ce que tu regardes.",
    ajouts: [
      "Chaque page a maintenant son ambiance : éphéméride pour Aujourd'hui et le Calendrier, vidéoclub pour la Bibliothèque, salle de ciné, salon TV, ruelle de nuit, planche de manga, pop art et salle d'arcade pour les types, réveillon pour le Bilan, et une ambiance chaleureuse pour les Amis.",
      "Chaque page existe en version jour et en version nuit : le bouton en haut à droite passe de système à clair puis sombre, et Omnilog s'en souvient page par page.",
      "Un nouveau logo pour l'app et l'onglet du navigateur : le Ω d'Omnilog, d'où jaillissent un chapeau de paille et une manette autour d'une bobine de film. Choisis-le sombre ou clair dans Réglages.",
      "Dans la barre du haut, « Ωmnilog » prend le style de chaque page.",
      "Omnilog s'ouvre directement sur Aujourd'hui.",
      "Critiques « spoiler » : coche la case, et tes amis qui n'en sont pas encore au même point verront d'abord une alerte.",
      "Gras, italique, souligné et barré dans les critiques, les commentaires et les petits mots.",
      "« + Ajouter » sur la page d'un type : la recherche s'ouvre déjà filtrée sur ce type.",
      "Une visite guidée pour découvrir l'app (Réglages → Revoir la visite).",
      "Et cette fenêtre, qui te présentera les nouveautés de chaque mise à jour.",
    ],
    ameliorations: [
      "Sur la page d'un type, une pastille par statut ouvre directement la liste filtrée.",
      "Modifier une critique garde maintenant sa mise en forme.",
      "Réglages, Animations : coupe les animations si tu préfères une app immobile.",
    ],
    correctifs: [
      "La quête du jour d'un jeu n'affiche plus que ton point d'étape.",
      "La page Réglages ne déborde plus sur téléphone.",
      "Sur PC, l'éditeur de critique d'un épisode ou d'un numéro prend toute la largeur.",
    ],
  },
];

const parse = (version: string) => version.split(/[.-]/).slice(0, 3).map((n) => Number.parseInt(n, 10) || 0);

/** Compare deux versions « 1.2.3 » : négatif si a < b, 0 si égales, positif si a > b. */
export function compareVersions(a: string, b: string): number {
  const [x, y] = [parse(a), parse(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

/**
 * Notes à montrer à quelqu'un qui a vu celles de `seen` (null : aucune) alors que l'app est en `current` : les versions
 * plus récentes que `seen`, jusqu'à `current` comprise (s'il a manqué plusieurs mises à jour, toutes).
 * Pas de notes pour la version en cours (oubli) : rien à montrer.
 */
export function unseenNotes(seen: string | null, current: string, notes: ReleaseNotes[] = RELEASE_NOTES): ReleaseNotes[] {
  if (!notes.some((n) => n.version === current)) return [];
  return notes.filter((n) => compareVersions(n.version, current) <= 0 && (seen === null || compareVersions(n.version, seen) > 0));
}
