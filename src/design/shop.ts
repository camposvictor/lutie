/**
 * Everything that changes from one shop to another, as data. A shop passes its own `Shop` to
 * `mountEditor`; this site uses `DEFAULT_SHOP`.
 */
import { PRESETS } from "./catalog/presets";
import type { LanguageId } from "./language";
import type { Design } from "./types";

/** Values in reais. */
export interface PriceTable {
  /** Day the prices were checked, as "YYYY-MM-DD". */
  checkedOn: string;
  /** Where they come from; not shown. */
  source: string;
  /** The guitar with a hollow body and no headstock. */
  base: number;
  extras: { headstock: number; led: number; whammy: number; engravedName: number };
  /** Everything else in the table applies to both sizes. */
  cavaquinho: { base: number; solid: number };
  /**
   * Charged once when the guitar strays from its two palette colors (`isOutsideColorStandard` in
   * rules.ts). null: the interface says "a consultar".
   */
  colorFee: number | null;
}

/** "two-colors": each part takes one of the guitar's two colors. "full": any palette color. */
export type ColorMode = "two-colors" | "full";
export type ThemeId = "silk" | "original";

export interface Shop {
  name: string;
  /**
   * "visitor": the browser's language, with a picker. Left out: pt-BR. A shop's own texts are not
   * translated.
   */
  language?: LanguageId | "visitor";
  /** Drawn as a mask, in the interface's own color. null: the name is written instead. */
  logo: { src: string; width: number; height: number } | null;
  /** Where the brand leads. null: it is not a link. */
  homeUrl: string | null;
  /** Page that explains the project, linked from the credits. Left out: no link. */
  aboutUrl?: string;
  /** Where to send the summary; shown by the default final action. */
  contacts: readonly { label: string; href: string }[];
  /** Only reais: the "R$" is written in the interface. */
  currency: "BRL";
  /** null: no price, total or "a consultar" anywhere. */
  prices: PriceTable | null;
  /** The full mode is always available at `?customizacao=completa`. */
  colorMode: ColorMode;
  /** What opens without a link or a saved guitar. Left out: `INITIAL_DESIGN`. */
  initialDesign?: Design;
  defaultTheme: ThemeId;
  /** Always `defaultTheme`: no picker, and `?tema=` and a saved choice do not count. */
  lockTheme?: boolean;
  /** Where the browser keeps the chosen theme. */
  themeStorageKey: string;
  imageFileName: string;
}

export const DEFAULT_SHOP: Shop = {
  name: "Lutiê",
  language: "visitor",
  logo: null,
  homeUrl: null,
  aboutUrl: "https://github.com/camposvictor/lutie#readme",
  contacts: [],
  currency: "BRL",
  prices: null,
  colorMode: "full",
  initialDesign: PRESETS.find(({ id }) => id === "arcade")?.design,
  defaultTheme: "original",
  themeStorageKey: "lutie:theme",
  imageFileName: "guitarra-lutie.png",
};
