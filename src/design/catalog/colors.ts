import { t, translateName } from "../language";
import type { ColorId, HexColor } from "../types";

export interface PaletteColor {
  id: string;
  name: string;
  /** Value from the published palette, used in the picker. */
  picker: HexColor;
  /** Value used in 3D. Same as the picker's until there is a physical sample. */
  material: HexColor;
}

function color(
  id: string,
  name: string,
  picker: HexColor,
  material: HexColor = picker,
): PaletteColor {
  return { id, name, picker, material };
}

/** The ids go into saved links: a new color also needs a code in design/shareLink.ts. */
export const COLORS: readonly PaletteColor[] = [
  color("black", "Preto", "#11171e"),
  color("white", "Branco", "#ffffff"),
  color("gray", "Cinza", "#5b6770"),
  color("hot-pink", "Rosa Pink", "#b916a3"),
  color("dark-purple", "Roxo Escuro", "#502d6d"),
  color("lilac", "Lilás", "#ac97dc"),
  color("red", "Vermelho", "#e00500"),
  color("orange", "Laranja", "#fe6821"),
  color("yellow", "Amarelo", "#fedc00"),
  color("avocado-green", "Verde Abacate", "#b7bf11"),
  color("military-green", "Verde Militar", "#125840"),
  color("mint-green", "Verde Menta", "#81dfa6"),
  color("aqua-green", "Verde Água", "#24bd9f"),
  color("dark-blue", "Azul Escuro", "#1a1c8f"),
  color("light-blue", "Azul Claro", "#01b1d3"),
];

const COLORS_BY_ID = new Map(COLORS.map((c) => [c.id, c]));
const HEX_PATTERN = /^#[0-9a-f]{6}$/;

export function isPaletteColor(value: ColorId): boolean {
  return COLORS_BY_ID.has(value);
}

export function isCustomColor(value: ColorId): value is HexColor {
  return HEX_PATTERN.test(value);
}

function resolveHex(value: ColorId, field: "picker" | "material"): HexColor {
  if (isCustomColor(value)) return value;
  return COLORS_BY_ID.get(value)?.[field] ?? "#5b6770";
}

export const toPickerHex = (value: ColorId): HexColor => resolveHex(value, "picker");
export const toMaterialHex = (value: ColorId): HexColor => resolveHex(value, "material");

export function getColorName(value: ColorId): string {
  return (
    translateName(COLORS_BY_ID.get(value)?.name ?? "") ||
    t("Cor livre {hex}", { hex: value.toUpperCase() })
  );
}

/** Red, green and blue, from 0 to 255. */
export const toRgbChannels = (hex: string) =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/** WCAG relative luminance, from 0 to 1. */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = toRgbChannels(hex).map((channel) => {
    const v = channel / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * From headstock to body: green, red, yellow, blue, orange. The palette has no pure green or blue;
 * those two shades are approximations until there is a physical sample.
 */
export const NOTE_COLORS: readonly [HexColor, HexColor, HexColor, HexColor, HexColor] = [
  "#1fa84a",
  "#e00500",
  "#fedc00",
  "#1565d8",
  "#fe6821",
];

/** Translucent with the LED off. */
export const SILVER_HEX: HexColor = "#c9cdd2";
/** Middle tone of the strum bar's blue-to-purple gradient with the LED lit. */
export const STRUM_BAR_LIGHT_HEX: HexColor = "#5b3df5";
