import { create } from "zustand";
import { DEFAULT_SHOP, type PriceTable, type Shop } from "../design/shop";

/** The shop this page belongs to. `mountEditor` sets it. */
export const useShop = create<Shop>(() => DEFAULT_SHOP);

export type PricePatch = {
  [K in keyof PriceTable]?: PriceTable[K] extends object ? Partial<PriceTable[K]> : PriceTable[K];
};

/** New prices with the page open: everything on screen follows. A site without prices stays so. */
export function updatePrices(patch: PricePatch): void {
  useShop.setState(({ prices }) => ({
    prices: prices && {
      ...prices,
      ...patch,
      extras: { ...prices.extras, ...patch.extras },
      cavaquinho: { ...prices.cavaquinho, ...patch.cavaquinho },
    },
  }));
}
