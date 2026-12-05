// Page publique « Demander un accès à Omnilog » : un petit Worker séparé, volontairement hors de Cloudflare Access
// (le site, lui, reste entièrement protégé). Il ne sait faire qu'une chose : enregistrer une demande dans la base.
// L'administrateur est prévenu par la tâche programmée du site (notification), et décide dans /admin.
// Anti-robot : Cloudflare Turnstile. Limites : une demande en attente par email, 20 en attente au plus.
import { createSignupRequest, parseSignupInput } from "../../src/lib/signup";

interface Env {
  DB: D1Database;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
}

const escape = (value: string) => value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const CSP = [
  "default-src 'none'",
  "script-src https://challenges.cloudflare.com",
  "frame-src https://challenges.cloudflare.com",
  "connect-src https://challenges.cloudflare.com",
  "style-src 'unsafe-inline'",
  "img-src 'self' data:",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
].join("; ");

function page(body: string, status = 200): Response {
  const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Demander un accès · Omnilog</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; min-height: 100vh; background: #0a0a0a; color: #fff; font: 16px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 32rem; margin: 0 auto; padding: 3rem 1rem; }
  h1 { font-size: 1.9rem; margin: 0 0 .5rem; }
  p { color: rgba(255,255,255,.72); }
  label { display: block; margin: 1rem 0 .3rem; font-weight: 600; }
  small { color: rgba(255,255,255,.5); }
  input, textarea { box-sizing: border-box; width: 100%; padding: .55rem .75rem; border-radius: .6rem; border: 1px solid rgba(255,255,255,.18);
    background: #171717; color: #fff; font: inherit; }
  input:focus, textarea:focus { outline: none; border-color: rgba(255,255,255,.45); }
  textarea { min-height: 6rem; resize: vertical; }
  button { margin-top: 1.2rem; padding: .6rem 1.1rem; border: 0; border-radius: .6rem; background: #0ea5e9; color: #000; font: 600 1rem system-ui, sans-serif; cursor: pointer; }
  button:hover { background: #38bdf8; }
  .error { padding: .7rem .9rem; border-radius: .6rem; background: rgba(239,68,68,.12); color: #fca5a5; border: 1px solid rgba(239,68,68,.35); }
  .ok { padding: .9rem 1rem; border-radius: .6rem; background: rgba(16,185,129,.12); border: 1px solid rgba(16,185,129,.35); color: #a7f3d0; }
  .turnstile { margin-top: 1.2rem; min-height: 65px; }
</style>
</head>
<body><main>${body}</main></body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": CSP,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "no-store",
    },
  });
}

function form(env: Env, values: Record<string, string> = {}, error?: string): Response {
  const v = (k: string) => escape(values[k] ?? "");
  return page(
    `<h1>Omnilog</h1>
<p>Omnilog rassemble films, séries, animés, mangas, comics et jeux : listes, progression, journal et bilan de l'année. Il est ouvert sur invitation : demande un accès, son administrateur te répondra en t'ouvrant l'accès.</p>
${error ? `<p class="error" role="alert">${escape(error)}</p>` : ""}
<form method="post" action="/">
  <label for="email">Email</label>
  <input id="email" name="email" type="email" required maxlength="254" autocomplete="email" value="${v("email")}">
  <small>Celui avec lequel tu te connecteras (code reçu par email). Jamais montré aux autres.</small>
  <label for="username">Pseudo souhaité</label>
  <input id="username" name="username" required minlength="3" maxlength="20" pattern="[\\p{L}\\p{N}_.\\-]{3,20}" autocomplete="nickname" value="${v("username")}">
  <small>3 à 20 caractères : lettres, chiffres, « _ », « - » ou « . ».</small>
  <label for="message">Un petit mot <small>(facultatif)</small></label>
  <textarea id="message" name="message" maxlength="500">${v("message")}</textarea>
  <div class="turnstile"><div class="cf-turnstile" data-sitekey="${escape(env.TURNSTILE_SITE_KEY ?? "")}" data-theme="dark" data-language="fr"></div></div>
  <button type="submit">Envoyer ma demande</button>
</form>
<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>`,
    error ? 400 : 200,
  );
}

/** Vérifie le jeton Turnstile auprès de Cloudflare. */
async function humanCheck(env: Env, token: string, ip: string | null): Promise<boolean> {
  if (!token) return false;
  const body = new FormData();
  body.append("secret", env.TURNSTILE_SECRET_KEY ?? "");
  body.append("response", token);
  if (ip) body.append("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
    const json = (await res.json()) as { success?: boolean };
    return json.success === true;
  } catch {
    return false;
  }
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== "/") return new Response("Introuvable", { status: 404 });
    if (!env.TURNSTILE_SITE_KEY || !env.TURNSTILE_SECRET_KEY) {
      return page("<h1>Omnilog</h1><p>Les demandes d'accès ne sont pas encore ouvertes. Reviens un peu plus tard !</p>", 503);
    }
    if (request.method === "GET" || request.method === "HEAD") return form(env);
    if (request.method !== "POST") return new Response("Méthode non permise", { status: 405, headers: { Allow: "GET, POST" } });

    let data: FormData;
    try {
      data = await request.formData();
    } catch {
      return form(env, {}, "Formulaire illisible : réessaie.");
    }
    const values = Object.fromEntries(["email", "username", "message"].map((k) => [k, String(data.get(k) ?? "").slice(0, 1000)]));
    if (!(await humanCheck(env, String(data.get("cf-turnstile-response") ?? ""), request.headers.get("CF-Connecting-IP")))) {
      return form(env, values, "La vérification anti-robot a échoué : réessaie.");
    }
    const input = parseSignupInput(values);
    if (typeof input === "string") return form(env, values, input);
    const result = await createSignupRequest(env.DB, input);
    if (result !== "ok") return form(env, values, result);
    return page(
      `<h1>Demande envoyée ✅</h1>
<p class="ok">Merci ${escape(input.username)} ! L'administrateur d'Omnilog vient d'être prévenu.</p>
<p>S'il accepte, tu pourras te connecter à Omnilog avec <strong>${escape(input.email)}</strong> : un code de connexion te sera envoyé à cette adresse. Il n'y a pas d'autre réponse par email : demande-lui directement si tu as un doute.</p>`,
    );
  },
} satisfies ExportedHandler<Env>;
