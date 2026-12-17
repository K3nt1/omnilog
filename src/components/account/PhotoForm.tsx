"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Avatar } from "../ambiance/Chaleur";

const OUT = 256; // taille de la photo enregistrée (carrée)
const VIEW = 260; // taille du cadre de recadrage à l'écran
const MAX_BYTES = 120_000; // comme le serveur (src/lib/avatar.ts)

type Crop = { img: HTMLImageElement; url: string; zoom: number; x: number; y: number };

/** Échelle pour que l'image couvre tout le cadre (zoom 1). */
const coverScale = (img: HTMLImageElement, size: number) => size / Math.min(img.naturalWidth, img.naturalHeight);

/** Garde l'image collée aux bords du cadre (jamais de vide dans le rond). */
function clamp(c: Crop): Crop {
  const s = coverScale(c.img, VIEW) * c.zoom;
  const maxX = Math.max(0, (c.img.naturalWidth * s - VIEW) / 2);
  const maxY = Math.max(0, (c.img.naturalHeight * s - VIEW) / 2);
  return { ...c, x: Math.min(maxX, Math.max(-maxX, c.x)), y: Math.min(maxY, Math.max(-maxY, c.y)) };
}

/** Dessine le recadrage en OUT × OUT et l'encode en WebP (JPEG si le navigateur ne sait pas), en baissant la qualité si besoin. */
async function exportCrop(c: Crop): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = OUT;
  canvas.height = OUT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const k = OUT / VIEW;
  const s = coverScale(c.img, VIEW) * c.zoom * k;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(c.img, OUT / 2 + c.x * k - (c.img.naturalWidth * s) / 2, OUT / 2 + c.y * k - (c.img.naturalHeight * s) / 2, c.img.naturalWidth * s, c.img.naturalHeight * s);
  const encode = (type: string, q: number) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, q));
  for (const q of [0.86, 0.72, 0.55]) {
    let blob = await encode("image/webp", q);
    if (!blob || blob.type !== "image/webp") blob = await encode("image/jpeg", q);
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  return null;
}

/** Réglages du profil → Photo : choisir une image, la recadrer dans un rond, l'enregistrer ; ou la retirer. */
export function PhotoForm({ username, photo }: { username: string; photo: number | null }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [crop, setCrop] = useState<Crop | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);

  useEffect(() => () => { if (crop) URL.revokeObjectURL(crop.url); }, [crop]);

  function pick(file: File | undefined) {
    setError(null);
    if (!file) return;
    if (!file.type.startsWith("image/")) return setError("Choisis une image.");
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => setCrop({ img, url, zoom: 1, x: 0, y: 0 });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setError("Cette image n'a pas pu être ouverte (essaie un JPEG ou un PNG).");
    };
    img.src = url;
  }

  async function send(method: "PUT" | "DELETE", body?: Blob) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/compte/photo", { method, body, headers: body ? { "Content-Type": body.type } : undefined });
      if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Ça n'a pas marché.");
      setCrop(null);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ça n'a pas marché.");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!crop) return;
    const blob = await exportCrop(crop);
    if (!blob) return setError("Impossible de préparer l'image.");
    await send("PUT", blob);
  }

  const scale = crop ? coverScale(crop.img, VIEW) * crop.zoom : 1;

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <Avatar username={username} size={64} photo={photo} />
        <button type="button" onClick={() => input.current?.click()} disabled={busy} className="rounded-lg bg-sky-500 px-3 py-1.5 font-medium text-black hover:bg-sky-400 disabled:opacity-50">
          {photo ? "Changer la photo" : "Ajouter une photo"}
        </button>
        {photo && (
          <button type="button" onClick={() => send("DELETE")} disabled={busy} className="rounded-lg border border-white/20 px-3 py-1.5 hover:bg-white/10 disabled:opacity-50">
            Retirer
          </button>
        )}
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {!crop && error && <p className="text-rose-300">{error}</p>}
      <p className="text-xs text-white/50">Visible de tes amis et des membres d&apos;Omnilog ; sans photo, ton initiale s&apos;affiche.</p>

      {crop &&
        createPortal(
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4" role="dialog" aria-modal="true" aria-label="Recadrer la photo">
            <div className="w-full max-w-sm space-y-4 rounded-2xl border border-white/15 bg-neutral-950 p-5 text-white">
              <h2 className="font-display text-xl font-bold">Recadrer la photo</h2>
              <div
                className="relative mx-auto cursor-grab touch-none select-none overflow-hidden rounded-full bg-neutral-800 active:cursor-grabbing"
                style={{ width: VIEW, height: VIEW }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current = { px: e.clientX, py: e.clientY, x: crop.x, y: crop.y };
                }}
                onPointerMove={(e) => {
                  const d = drag.current;
                  if (d) setCrop((c) => c && clamp({ ...c, x: d.x + e.clientX - d.px, y: d.y + e.clientY - d.py }));
                }}
                onPointerUp={() => (drag.current = null)}
                onPointerCancel={() => (drag.current = null)}
                onWheel={(e) => setCrop((c) => c && clamp({ ...c, zoom: Math.min(4, Math.max(1, c.zoom - e.deltaY * 0.002)) }))}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- aperçu local (blob:) */}
                <img
                  src={crop.url}
                  alt=""
                  draggable={false}
                  className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
                  style={{
                    width: crop.img.naturalWidth * scale,
                    height: crop.img.naturalHeight * scale,
                    transform: `translate(calc(-50% + ${crop.x}px), calc(-50% + ${crop.y}px))`,
                  }}
                />
              </div>
              <label className="flex items-center gap-3 text-sm text-white/70">
                Zoom
                <input
                  type="range"
                  min={1}
                  max={4}
                  step={0.01}
                  value={crop.zoom}
                  onChange={(e) => setCrop((c) => c && clamp({ ...c, zoom: Number(e.target.value) }))}
                  className="flex-1 accent-sky-400"
                />
              </label>
              <p className="text-xs text-white/50">Fais glisser l&apos;image pour la placer dans le rond.</p>
              {error && <p className="text-sm text-rose-300">{error}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setCrop(null)} disabled={busy} className="rounded-lg border border-white/20 px-3 py-1.5 hover:bg-white/10">
                  Annuler
                </button>
                <button type="button" onClick={save} disabled={busy} className="rounded-lg bg-sky-500 px-3 py-1.5 font-medium text-black hover:bg-sky-400 disabled:opacity-50">
                  {busy ? "…" : "Enregistrer"}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
