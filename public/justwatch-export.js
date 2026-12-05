// Export JustWatch → Omnilog.
// À coller dans la console du navigateur (F12, onglet Console) sur justwatch.com, connecté, page « Mes listes ».
// Un petit panneau apparaît en bas à droite. Pour chaque onglet (Watchlist, Vu, J'aime) : ouvre l'onglet, puis
// « Ajouter cet onglet » (la page défile jusqu'en bas pour charger tous les titres). Puis « Télécharger le fichier » :
// justwatch-<date>.json, à importer dans Omnilog (Importer → JustWatch).
// Le script ne fait que lire la page affichée : rien n'est envoyé ailleurs, rien n'est modifié sur JustWatch.
(() => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  if (!/(^|\.)justwatch\.com$/.test(location.hostname)) {
    console.error("[Omnilog] Ouvre d'abord justwatch.com (Mes listes), puis colle le script dans sa console.");
    return;
  }
  if (window.__omnilogJW) {
    window.__omnilogJW.show();
    return;
  }

  /** Titres relevés, par titre + année + type. */
  const titles = new Map();
  const TABS = { watchlist: "Watchlist", seenlist: "Vu", likelist: "J'aime" };

  /** Onglet ouvert : « watchlist », « seenlist », « likelist » (ou null). */
  const currentTab = () => {
    const tab = new URL(location.href).searchParams.get("inner_tab");
    return tab && tab in TABS ? tab : null;
  };

  /** Une carte → { title, year, kind, watchlist, seen, liked }. */
  function readCard(card, tab) {
    const heading = card.querySelector(".title-card-heading");
    if (!heading) return null;
    const info = heading.querySelector(".title-card-heading__info");
    const year = Number(info?.textContent.match(/\d{4}/)?.[0]) || null;
    const title = [...heading.childNodes]
      .filter((n) => n !== info)
      .map((n) => n.textContent)
      .join("")
      .replace(/\s+/g, " ")
      .trim();
    if (!title) return null;
    // Boutons rapides de l'affiche : chacun dit si le titre est dans la liste (classe « --selected »).
    const state = {};
    for (const item of card.querySelectorAll(".title-poster-quick-actions-content__bubbles__item")) {
      const icon = item.querySelector("svg")?.getAttribute("data-icon");
      if (icon) state[icon] = item.className.includes("--selected");
    }
    // Une série n'a pas de bouton « Vu » (elle se coche épisode par épisode).
    const kind = "jw-check-icon" in state ? "movie" : "show";
    return {
      title,
      year,
      kind,
      watchlist: state.bookmark === true || tab === "watchlist",
      seen: state["jw-check-icon"] === true || tab === "seenlist" || tab === "likelist",
      liked: state["thumbs-up"] === true || tab === "likelist",
    };
  }

  /** Lit les cartes affichées (sans défiler) et les ajoute ; renvoie le nombre de cartes lues. */
  function readPage() {
    const tab = currentTab();
    let read = 0;
    for (const card of document.querySelectorAll(".title-card")) {
      const t = readCard(card, tab);
      if (!t) continue;
      read++;
      const key = `${t.kind}|${t.title.toLowerCase()}|${t.year ?? ""}`;
      const old = titles.get(key);
      titles.set(
        key,
        old ? { ...old, watchlist: old.watchlist || t.watchlist, seen: old.seen || t.seen, liked: old.liked || t.liked } : t,
      );
    }
    return read;
  }

  /** Fait défiler jusqu'à ce que tous les titres de l'onglet soient chargés. */
  async function loadAll(onProgress) {
    const expected = Number(document.querySelector(".title-list-card")?.getAttribute("titlesamount")) || null;
    let last = -1;
    let still = 0;
    for (let i = 0; i < 600; i++) {
      const count = document.querySelectorAll(".title-card").length;
      onProgress(count, expected);
      if (expected && count >= expected) break;
      if (count === last) {
        if (++still >= 8) break; // plus rien ne se charge
      } else {
        still = 0;
        last = count;
      }
      window.scrollTo(0, document.documentElement.scrollHeight);
      await sleep(600);
    }
  }

  // ---------- Panneau ----------
  const panel = document.createElement("div");
  panel.style.cssText =
    "position:fixed;right:16px;bottom:16px;z-index:2147483647;width:300px;padding:14px;border-radius:12px;" +
    "background:#0a0a0a;color:#fff;font:14px/1.45 system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.6);" +
    "border:1px solid rgba(255,255,255,.18)";
  panel.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
      <strong>Omnilog · export JustWatch</strong>
      <button data-close style="background:none;border:0;color:#aaa;font-size:18px;cursor:pointer" title="Fermer">×</button>
    </div>
    <p data-tab style="margin:0 0 8px;color:#bbb"></p>
    <p data-count style="margin:0 0 10px"></p>
    <button data-add style="width:100%;padding:8px;border:0;border-radius:8px;background:#0ea5e9;color:#000;font-weight:600;cursor:pointer">Ajouter cet onglet</button>
    <button data-download style="width:100%;margin-top:8px;padding:8px;border:0;border-radius:8px;background:#10b981;color:#000;font-weight:600;cursor:pointer">Télécharger le fichier</button>
    <p data-status style="margin:8px 0 0;color:#bbb;font-size:12px"></p>`;
  const $ = (name) => panel.querySelector(`[data-${name}]`);
  const done = new Set();

  function refresh(status) {
    const tab = currentTab();
    $("tab").textContent = tab
      ? `Onglet ouvert : ${TABS[tab]}${done.has(tab) ? " (déjà ajouté)" : ""}`
      : "Ouvre « Mes listes », puis l'onglet Watchlist, Vu ou J'aime.";
    const list = [...titles.values()];
    $("count").textContent =
      `${list.length} titres relevés : ${list.filter((t) => t.watchlist).length} en watchlist, ` +
      `${list.filter((t) => t.seen).length} vus, ${list.filter((t) => t.liked).length} aimés. ` +
      `Onglets ajoutés : ${[...done].map((t) => TABS[t]).join(", ") || "aucun"}.`;
    if (status !== undefined) $("status").textContent = status;
  }

  async function addTab() {
    const button = $("add");
    button.disabled = true;
    try {
      await loadAll((count, expected) => refresh(`Chargement des titres… ${count}${expected ? ` / ${expected}` : ""}`));
      const read = readPage();
      const tab = currentTab();
      if (tab) done.add(tab);
      window.scrollTo(0, 0);
      const missing = ["watchlist", "seenlist", "likelist"].filter((t) => !done.has(t)).map((t) => TABS[t]);
      refresh(
        `${read} titres lus dans cet onglet.` +
          (missing.length
            ? ` Ouvre maintenant l'onglet ${missing[0]} et ajoute-le${missing.length > 1 ? `, puis ${missing.slice(1).join(", ")}` : ""}.`
            : " Tout est relevé : télécharge le fichier."),
      );
    } finally {
      button.disabled = false;
    }
  }

  function download() {
    if (titles.size === 0) {
      refresh("Rien à télécharger : ajoute d'abord un onglet.");
      return;
    }
    const data = { format: "omnilog-justwatch-1", exportedAt: new Date().toISOString(), titles: [...titles.values()] };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `justwatch-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    refresh(`Fichier téléchargé (${titles.size} titres). Importe-le dans Omnilog : Importer → JustWatch.`);
  }

  $("add").addEventListener("click", addTab);
  $("download").addEventListener("click", download);
  $("close").addEventListener("click", () => panel.remove());
  // L'onglet change sans recharger la page : le panneau suit.
  const timer = setInterval(() => (document.body.contains(panel) ? refresh() : clearInterval(timer)), 1000);

  window.__omnilogJW = {
    show: () => {
      if (!document.body.contains(panel)) document.body.appendChild(panel);
      refresh();
    },
    readPage,
    titles: () => [...titles.values()],
  };
  window.__omnilogJW.show();
  console.log("%c[Omnilog]", "color:#38bdf8;font-weight:bold", "Panneau ouvert en bas à droite de la page.");
})();
