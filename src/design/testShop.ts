import { DEFAULT_SHOP, type PriceTable, type Shop } from "./shop";

/** For tests only: made-up values, one different from the other. */
export const TEST_PRICES: PriceTable = {
  checkedOn: "2026-01-31",
  source: "Tabela de teste",
  base: 1000,
  extras: { headstock: 100, led: 20, whammy: 30, engravedName: 4 },
  cavaquinho: { base: 700, solid: 50 },
  colorFee: null,
};

export const TEST_SHOP: Shop = {
  ...DEFAULT_SHOP,
  name: "Loja de Teste",
  aboutUrl: undefined,
  initialDesign: undefined,
  language: "pt-BR",
  prices: TEST_PRICES,
  colorMode: "two-colors",
};
