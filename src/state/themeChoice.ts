import type { Shop, ThemeId } from "../design/shop";

/**
 * The visuals of the site. No React here: pages outside the editor share this choice. The ids are in
 * links and in what browsers saved; the names go through `t`.
 */
export const THEMES = [
  { id: "silk", name: "Cartaz" },
  { id: "original", name: "Palco" },
] as const satisfies readonly { id: ThemeId; name: string }[];
export type { ThemeId };

export const parseTheme = (text: string | null): ThemeId | null =>
  THEMES.find((t) => t.id === text)?.id ?? null;

/** Private browsing and blocked storage throw just from touching `localStorage`. */
export function readTheme(key: string): ThemeId | null {
  try {
    return parseTheme(localStorage.getItem(key));
  } catch {
    return null;
  }
}

/** False when there is nowhere to save it. */
export function saveTheme(key: string, theme: ThemeId): boolean {
  try {
    localStorage.setItem(key, theme);
    return true;
  } catch {
    return false;
  }
}

/** `?tema=` outranks the saved choice, without replacing it. */
export const readInitialTheme = (
  search: string,
  shop: Pick<Shop, "defaultTheme" | "themeStorageKey" | "lockTheme">,
): ThemeId => {
  if (shop.lockTheme) return shop.defaultTheme;
  return (
    parseTheme(new URLSearchParams(search).get("tema")) ??
    readTheme(shop.themeStorageKey) ??
    shop.defaultTheme
  );
};
