import { afterEach, expect, it } from "vitest";
import { isFullCustomization, isFullCustomizationUrl } from "./customization";
import { useShop } from "./shop";

afterEach(() => useShop.setState(useShop.getInitialState()));

it("a shop that sells two colors has it at one address only", () => {
  useShop.setState({ colorMode: "two-colors" });
  for (const search of ["?customizacao=completa", "?a=1&customizacao=completa"])
    expect(isFullCustomizationUrl(search), search).toBe(true);
  for (const search of [
    "",
    "?customizacao",
    "?customizacao=",
    "?customizacao=Completa",
    "?completa",
  ])
    expect(isFullCustomizationUrl(search), search).toBe(false);
  expect(isFullCustomization()).toBe(false);
});

it("is always on when the shop sells any color", () => {
  useShop.setState({ colorMode: "full" });
  expect(isFullCustomization()).toBe(true);
});
