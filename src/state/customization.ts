import { useShop } from "./shop";

const PARAMETER = "customizacao";

export const isFullCustomizationUrl = (search: string): boolean =>
  new URLSearchParams(search).get(PARAMETER) === "completa";

/**
 * Any palette color on each part, instead of only the guitar's two. A shop that sells two colors
 * still has it at `?customizacao=completa`. Links keep the query string, so what is shared from it
 * opens in it. Fixed for the page's life: changing the query string reloads it.
 */
export const isFullCustomization = (): boolean =>
  useShop.getState().colorMode === "full" ||
  (typeof window !== "undefined" && isFullCustomizationUrl(window.location?.search ?? ""));
