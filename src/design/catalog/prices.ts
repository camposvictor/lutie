/** What each charged item is called. The values belong to the shop: see design/shop.ts. */
export const PRICE_LABELS = {
  headstock: "Headstock",
  led: "LEDs e botões translúcidos",
  whammy: "Corpo sólido com whammy bar",
  engravedName: "Nome no braço",
  cavaquinhoSolid: "Corpo sólido",
  colorFee: "Fora do padrão de cores",
  /** Never has a price of its own. */
  fretsNotes: "Botões nas cinco cores",
} as const;

export const formatReais = (value: number): string => `R$\u00a0${value}`;
