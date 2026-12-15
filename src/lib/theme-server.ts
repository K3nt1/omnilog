// Thème par page et animations : enregistrement sur le compte (migration 0031).
import { parseThemes, type ThemeMode, type ThemePage } from "./theme";
import type { UserId } from "./user";

/** Thème d'une page : « systeme » retire le choix, « jour » ou « nuit » l'enregistre. */
export async function setPageTheme(db: D1Database, userId: UserId, page: ThemePage, mode: ThemeMode): Promise<void> {
  const row = await db.prepare("SELECT themes_json FROM users WHERE id = ?").bind(userId).first<{ themes_json: string | null }>();
  const themes = parseThemes(row?.themes_json);
  if (mode === "systeme") delete themes[page];
  else themes[page] = mode;
  const json = Object.keys(themes).length > 0 ? JSON.stringify(themes) : null;
  await db.prepare("UPDATE users SET themes_json = ? WHERE id = ?").bind(json, userId).run();
}

/** Toutes les pages reviennent au thème du système. */
export async function resetThemes(db: D1Database, userId: UserId): Promise<void> {
  await db.prepare("UPDATE users SET themes_json = NULL WHERE id = ?").bind(userId).run();
}

export async function setAnimations(db: D1Database, userId: UserId, on: boolean): Promise<void> {
  await db.prepare("UPDATE users SET animations = ? WHERE id = ?").bind(on ? 1 : 0, userId).run();
}
