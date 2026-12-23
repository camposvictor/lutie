/**
 * The interface is written in pt-BR, in the component that shows it, and `t` swaps each sentence for
 * the visitor's language. The sentence itself is the key: src/design/messages has the others.
 */
import { DE } from "./messages/de";
import { EN } from "./messages/en";
import { ES } from "./messages/es";
import { FR } from "./messages/fr";
import { IT } from "./messages/it";

export type Message = keyof typeof EN;

/** `name` in the language itself. Each one has a flag in src/editor/Flag.tsx. */
export const LANGUAGES = [
  { id: "en", name: "English" },
  { id: "pt-BR", name: "Português" },
  { id: "es", name: "Español" },
  { id: "fr", name: "Français" },
  { id: "de", name: "Deutsch" },
  { id: "it", name: "Italiano" },
] as const;
export type LanguageId = (typeof LANGUAGES)[number]["id"];

const MESSAGES: Record<LanguageId, Readonly<Record<string, string>> | null> = {
  "pt-BR": null,
  en: EN,
  es: ES,
  fr: FR,
  de: DE,
  it: IT,
};

/** Without a choice, the language the text is written in: what a shop and a server get. */
let current: LanguageId = "pt-BR";
export const getLanguage = (): LanguageId => current;
/** In the interface, use `chooseLanguage` of src/state, which also redraws. */
export function setLanguage(language: LanguageId): void {
  current = language;
}

/** "pt", "pt-PT" and "PT-br" all lead to "pt-BR". null: a language the site does not have. */
export function parseLanguage(text: string | null | undefined): LanguageId | null {
  const base = text?.toLowerCase().split(/[-_]/)[0];
  return LANGUAGES.find(({ id }) => id.toLowerCase().split("-")[0] === base)?.id ?? null;
}

/**
 * Names from the catalog. A shop's own, and proper names such as "Les Paul", have no translation and
 * stay as they are.
 */
export const translateName = (name: string): string => MESSAGES[current]?.[name] ?? name;

/** Read it while rendering, never in a module constant. `{name}` in the text takes `values.name`. */
export function t(
  message: Message,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return translateName(message).replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = values[key];
    if (value === undefined) throw new Error(`"${message}" needs a value for {${key}}`);
    return String(value);
  });
}
