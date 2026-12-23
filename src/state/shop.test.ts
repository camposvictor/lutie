import { afterEach, expect, it } from "vitest";
import { TEST_PRICES, TEST_SHOP } from "../design/testShop";
import { startShop, updatePrices, useShop } from "./shop";

afterEach(() => useShop.setState(useShop.getInitialState()));

it("does not lend this site's language and project link to a shop that leaves them out", () => {
  const { language: _language, aboutUrl: _aboutUrl, ...shop } = TEST_SHOP;
  startShop(shop);
  expect(useShop.getState().language).toBeUndefined();
  expect(useShop.getState().aboutUrl).toBeUndefined();
});

it("changes only the given prices", () => {
  useShop.setState(TEST_SHOP);
  updatePrices({ base: 1200, extras: { led: 25 }, colorFee: 40 });
  expect(useShop.getState().prices).toEqual({
    ...TEST_PRICES,
    base: 1200,
    extras: { ...TEST_PRICES.extras, led: 25 },
    colorFee: 40,
  });
  expect(TEST_PRICES.extras.led).toBe(20);
});

it("does not give prices to a site without them", () => {
  updatePrices({ base: 1200 });
  expect(useShop.getState().prices).toBeNull();
});
