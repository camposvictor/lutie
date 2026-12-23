import { create } from "zustand";
import { getLanguage, parseLanguage, setLanguage, type LanguageId } from "../design/language";
import type { Shop } from "../design/shop";

const STORAGE_KEY = "lutie:language";
const FALLBACK: LanguageId = "en";

/** Components that show text follow it, directly or through the editor. */
export const useLanguage = create<{ language: LanguageId }>(() => ({ language: getLanguage() }));

function readSaved(): LanguageId | null {
  try {
    return parseLanguage(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

/** The address (`?lang=`), then the saved choice, then the browser's languages, then English. */
export function detectLanguage(search: string, preferred: readonly string[]): LanguageId {
  const fromBrowser = () => preferred.map(parseLanguage).find((language) => language !== null);
  return (
    parseLanguage(new URLSearchParams(search).get("lang")) ??
    readSaved() ??
    fromBrowser() ??
    FALLBACK
  );
}

function applyLanguage(language: LanguageId) {
  setLanguage(language);
  document.documentElement.lang = language;
  useLanguage.setState({ language });
}

/** Before the first render. */
export function startLanguage({ language = "pt-BR" }: Pick<Shop, "language">): void {
  applyLanguage(
    language === "visitor" ? detectLanguage(location.search, navigator.languages) : language,
  );
}

export function chooseLanguage(language: LanguageId): void {
  applyLanguage(language);
  try {
    localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // Private browsing: the choice lasts while the page is open.
  }
}
