"use client";

// Visite guidée (v1.0) : à la première ouverture d'Aujourd'hui d'un nouveau compte (ou « Revoir la visite » dans
// Réglages). Chaque étape éclaire un élément du menu (repères data-tour de Nav.tsx, sur ordinateur et sur téléphone)
// avec une bulle d'explication ; la dernière mène à la page Importer.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

interface Step {
  /** Repère data-tour à éclairer ; absent : bulle au centre de l'écran. */
  target?: string;
  title: string;
  text: string;
}

const steps = (username: string): Step[] => [
  {
    title: `Bienvenue sur Omnilog${username ? `, ${username}` : ""} !`,
    text: "Films, séries, animés, mangas, jeux et comics : tout ce que tu regardes, lis et joues, au même endroit. Petit tour du propriétaire en une minute.",
  },
  {
    target: "aujourdhui",
    title: "Aujourd'hui",
    text: "Ta page du jour : ce que tu suis en ce moment, tes rappels, les nouveautés et les sorties de la semaine. C'est ici que tu arrives en ouvrant l'app.",
  },
  {
    target: "recherche",
    title: "Ajouter une œuvre",
    text: "Cherche un film, une série, un animé, un manga, un jeu ou un comic, puis range-le dans ta bibliothèque : à voir, en cours, terminé…",
  },
  {
    target: "bibliotheque",
    title: "Ta bibliothèque",
    text: "Tout ce que tu as ajouté, type par type, avec tes notes, tes critiques et ta progression épisode par épisode, chapitre par chapitre.",
  },
  {
    target: "calendrier",
    title: "Le calendrier",
    text: "Ce que tu as vu, lu et joué jour après jour, et les prochaines sorties de ce que tu suis.",
  },
  {
    target: "amis",
    title: "Tes amis",
    text: "Ajoute tes amis pour voir ce qu'ils regardent, commenter leurs critiques et leur laisser des petits mots sur leur watchlist.",
  },
  {
    target: "bilan",
    title: "Ton bilan",
    text: "Chaque 31 décembre, le récap de ton année : heures passées, podiums, records et mois par mois.",
  },
  {
    target: "theme",
    title: "Clair, sombre ou système",
    text: "Chaque page a son ambiance, en version jour et en version nuit. Ce bouton change le thème de la page où tu es.",
  },
  {
    target: "profil",
    title: "Ton profil",
    text: "Ton profil tel que tes amis le voient, et ses réglages : pseudo, export de tes données, idées et réclamations, déconnexion.",
  },
  {
    target: "outils",
    title: "Dernière étape : ton historique",
    text: "Tu viens de Letterboxd, MyAnimeList, Backloggd, Serializd… ? Ramène tout ton historique en quelques clics.",
  },
];

/** Premier élément visible portant ce repère (le menu d'ordinateur ou la barre du téléphone, selon l'écran). */
function findTarget(name: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(`[data-tour~="${name}"]`)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

type Box = { top: number; left: number; width: number; height: number };
const noop = () => () => {};
/** Se replacer quand la fenêtre change de taille ou défile. */
const subscribeLayout = (callback: () => void) => {
  window.addEventListener("resize", callback);
  window.addEventListener("scroll", callback, true);
  return () => {
    window.removeEventListener("resize", callback);
    window.removeEventListener("scroll", callback, true);
  };
};

/** Position de l'élément éclairé et taille de la fenêtre, en texte (valeur stable tant que rien ne bouge). */
function layoutOf(target: string | undefined): string {
  const el = target ? findTarget(target) : null;
  const r = el?.getBoundingClientRect();
  return [window.innerWidth, window.innerHeight, r ? `${r.top},${r.left},${r.width},${r.height}` : "", el?.dataset.tour ?? ""].join("|");
}
const PAD = 6;
const BUBBLE = 320;

export function GuidedTour({ username, replay }: { username: string; replay: boolean }) {
  const router = useRouter();
  // Rien côté serveur : la bulle se place d'après la fenêtre, connue seulement dans le navigateur.
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const list = steps(username);
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(true);
  const [bubbleHeight, setBubbleHeight] = useState(0);
  const primary = useRef<HTMLButtonElement>(null);
  const step = list[index];
  const last = index === list.length - 1;

  // Où est l'élément à éclairer (relu à chaque redimensionnement ou défilement).
  const layout = useSyncExternalStore<string>(subscribeLayout, () => layoutOf(step.target), () => "");
  const [vwText, vhText, rectText, tour] = layout.split("|");
  const vw = Number(vwText) || 1024;
  const vh = Number(vhText) || 768;
  const [top, left, w, h] = rectText ? rectText.split(",").map(Number) : [];
  const box: Box | null = rectText ? { top: top - PAD, left: left - PAD, width: w + PAD * 2, height: h + PAD * 2 } : null;
  // Téléphone : amis, bilan et importer sont dans « Plus ».
  const inMore = (tour ?? "").includes(" ");
  // Hauteur de la bulle, mesurée à l'affichage (pour la placer au-dessus de la barre du bas si besoin).
  const measureBubble = useCallback((el: HTMLDivElement | null) => {
    if (el) setBubbleHeight((h) => (h === el.offsetHeight ? h : el.offsetHeight));
    // Nouvelle étape, nouveau texte : nouvelle mesure (la fonction change avec l'étape, React la rappelle).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index]);

  useEffect(() => primary.current?.focus(), [index]);

  const finish = useCallback(
    (toImport: boolean) => {
      setOpen(false);
      // La visite ne se relance plus d'elle-même (sans attendre : si ça échoue, elle reviendra une fois de plus).
      void fetch("/api/compte/visite", { method: "POST" }).catch(() => {});
      if (toImport) router.push("/import");
      else if (replay) router.replace("/");
    },
    [replay, router],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish(false);
      else if (e.key === "ArrowRight" && !last) setIndex((i) => i + 1);
      else if (e.key === "ArrowLeft" && index > 0) setIndex((i) => i - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [finish, index, last]);

  if (!open || !mounted) return null;

  // Bulle : sous l'élément s'il y a la place (menu du haut), sinon au-dessus (barre du bas sur téléphone) ; au centre sans repère.
  const width = Math.min(BUBBLE, vw - 24);
  let style: React.CSSProperties;
  if (box) {
    const below = box.top + box.height + 12;
    const top = below + bubbleHeight + 12 <= vh ? below : Math.max(12, box.top - 12 - bubbleHeight);
    const left = Math.min(Math.max(12, box.left + box.width / 2 - width / 2), vw - width - 12);
    style = { top, left, width };
  } else {
    style = { top: Math.max(12, vh / 2 - bubbleHeight / 2), left: vw / 2 - width / 2, width };
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="visite-titre" className="fixed inset-0 z-[60]">
      {/* Voile : un trou lumineux autour de l'élément présenté (ou un voile plein pour l'accueil). */}
      {box ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute rounded-2xl ring-2 ring-white/80 transition-all duration-300 motion-reduce:transition-none"
          style={{ ...box, boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.62)" }}
        />
      ) : (
        <div aria-hidden="true" className="absolute inset-0 bg-black/60" />
      )}
      <div
        ref={measureBubble}
        className="absolute rounded-2xl border border-white/15 bg-neutral-900 p-5 text-white shadow-2xl transition-all duration-300 motion-reduce:transition-none"
        style={style}
      >
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-white/50">
          {index + 1} / {list.length}
        </p>
        <h2 id="visite-titre" className="mt-1 font-display text-xl font-bold">
          {step.title}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-white/80">
          {step.text}
          {inMore && <span className="text-white/60"> (dans le menu « Plus ».)</span>}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {last ? (
            <>
              <button ref={primary} type="button" onClick={() => finish(true)} className="rounded-full bg-white px-4 py-2 text-sm font-bold text-black hover:bg-white/90">
                Aller à Importer
              </button>
              <button type="button" onClick={() => finish(false)} className="rounded-full px-3 py-2 text-sm text-white/70 hover:text-white">
                Plus tard
              </button>
            </>
          ) : (
            <>
              <button ref={primary} type="button" onClick={() => setIndex(index + 1)} className="rounded-full bg-white px-4 py-2 text-sm font-bold text-black hover:bg-white/90">
                {index === 0 ? "C'est parti" : "Suivant"}
              </button>
              {index > 0 && (
                <button type="button" onClick={() => setIndex(index - 1)} className="rounded-full px-3 py-2 text-sm text-white/70 hover:text-white">
                  Précédent
                </button>
              )}
              <button type="button" onClick={() => finish(false)} className="ml-auto text-xs text-white/50 hover:text-white">
                Passer la visite
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
