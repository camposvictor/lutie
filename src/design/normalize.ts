import { BODIES, HEADSTOCKS, isCustomColor, isPaletteColor } from "./catalog/index";
import { DEFAULT_DESIGN } from "./defaults";
import { PART_GROUPS, ENGRAVED_NAME_MAX, type ColorId, type Design, type FretMode } from "./types";

const FRET_MODES: readonly FretMode[] = ["secondary", "notes", "custom", "led"];

/** Control characters, line breaks, lone surrogates and marks that flip the text direction. */
const FORBIDDEN_CHARACTERS =
  /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu;

/**
 * Limits by code points, without cutting an emoji or an accented letter in half.
 * Does not trim spaces: that would make it impossible to type a name with more than one word.
 */
export function normalizeEngravedName(value: unknown): string {
  if (typeof value !== "string") return "";
  const cleaned = value
    // Avoids processing a huge pasted text.
    .slice(0, 1000)
    .replace(FORBIDDEN_CHARACTERS, "")
    .normalize("NFC");
  let engravedName = "";
  let size = 0;
  for (const character of splitCharacters(cleaned)) {
    size += Array.from(character).length;
    if (size > ENGRAVED_NAME_MAX) break;
    engravedName += character;
  }
  return engravedName;
}

function splitCharacters(text: string): string[] {
  // Older browsers lack Intl.Segmenter.
  if (typeof Intl.Segmenter !== "function") return Array.from(text);
  return Array.from(
    new Intl.Segmenter("pt-BR").segment(text),
    (segmentData) => segmentData.segment,
  );
}

export function normalizeColor(value: unknown): ColorId | null {
  if (typeof value !== "string") return null;
  if (isPaletteColor(value)) return value;
  const hex = value.toLowerCase();
  return isCustomColor(hex) ? hex : null;
}

/** The solid guitar always has a whammy; the cavaquinho and the hollow body never do. */
const hasWhammy = ({ size, fill }: Pick<Design, "size" | "fill">): boolean =>
  size === "guitar" && fill === "solid";

/** Accepts any input and always returns a valid design, with only the known fields. */
export function normalizeDesign(input: unknown): Design {
  const raw = asRecord(input);
  const rawColors = asRecord(raw.colors);
  const colors: Design["colors"] = {};
  for (const group of PART_GROUPS) {
    const color = Object.hasOwn(rawColors, group) ? normalizeColor(rawColors[group]) : null;
    if (color) colors[group] = color;
  }
  const size = raw.size === "cavaquinho" ? "cavaquinho" : DEFAULT_DESIGN.size;
  const fill = raw.fill === "hollow" ? "hollow" : "solid";
  return {
    size,
    body: BODIES.find((c) => c.id === raw.body)?.id ?? DEFAULT_DESIGN.body,
    headstock:
      raw.headstock === null
        ? null
        : (HEADSTOCKS.find((h) => h.id === raw.headstock)?.id ?? DEFAULT_DESIGN.headstock),
    primary: normalizeColor(raw.primary) ?? DEFAULT_DESIGN.primary,
    secondary: normalizeColor(raw.secondary) ?? DEFAULT_DESIGN.secondary,
    colors,
    frets: FRET_MODES.find((mode) => mode === raw.frets) ?? DEFAULT_DESIGN.frets,
    ledLit: typeof raw.ledLit === "boolean" ? raw.ledLit : DEFAULT_DESIGN.ledLit,
    whammy: hasWhammy({ size, fill }),
    fill,
    engravedName: normalizeEngravedName(raw.engravedName),
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}
