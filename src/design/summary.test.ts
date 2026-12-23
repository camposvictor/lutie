import { describe, expect, it } from "vitest";
import { PRESETS } from "./catalog/index";
import { DEFAULT_DESIGN } from "./index";
import { DEFAULT_SHOP } from "./shop";
import { getColorsByVisibleArea, summarizeOwnColors, buildSummaryText } from "./summary";
import { TEST_SHOP } from "./testShop";

const getPresetDesign = (id: string) => PRESETS.find((p) => p.id === id)!.design;

describe("getColorsByVisibleArea", () => {
  it("shows the part colors when primary and secondary are the same", () => {
    const d = { ...DEFAULT_DESIGN, primary: "white", secondary: "white" };
    expect(getColorsByVisibleArea({ ...d, colors: { neckFront: "black" } })).toEqual([
      "white",
      "black",
    ]);
  });
  it("does not repeat a single color", () => {
    const d = { ...DEFAULT_DESIGN, primary: "white", secondary: "white" };
    expect(getColorsByVisibleArea(d)).toEqual(["white"]);
  });
  it("sorts by visible area", () => {
    expect(getColorsByVisibleArea(getPresetDesign("lime"))).toEqual(["avocado-green", "black"]);
  });
  it("ignores a part that is not visible", () => {
    const d = {
      ...getPresetDesign("tuxedo"),
      headstock: null,
      colors: { headstockFront: "lilac", engravedName: "dark-purple" },
    };
    expect(getColorsByVisibleArea(d)).toEqual(["black", "white"]);
  });
});

describe("summarizeOwnColors", () => {
  const summarize = (colors: typeof DEFAULT_DESIGN.colors) =>
    summarizeOwnColors({ ...DEFAULT_DESIGN, colors }, (group) => `<${group}>`);
  it("names the part, or says how many there are", () => {
    expect(summarize({})).toBeNull();
    expect(summarize({ strumBar: "lilac" })).toBe("<strumBar>");
    expect(summarize({ strumBar: "lilac", tuners: "lilac", controlPlate: "lilac" })).toBe(
      "3 peças",
    );
  });
});

describe("buildSummaryText", () => {
  it("carries the shop's name and prices, and the link only when given one", () => {
    const withoutLink = buildSummaryText(DEFAULT_DESIGN, { shop: TEST_SHOP });
    expect(withoutLink).toMatch(/^Guitarra Loja de Teste\n/);
    expect(withoutLink).toContain("Total: R$ 1130, sem frete");
    expect(withoutLink).toMatch(/sem frete$/);
    expect(buildSummaryText(DEFAULT_DESIGN, { shop: TEST_SHOP, link: "https://x.test" })).toBe(
      `${withoutLink}\n\nhttps://x.test`,
    );
  });
  it("says nothing about prices on a site without them", () => {
    const text = buildSummaryText({ ...DEFAULT_DESIGN, frets: "notes" }, { shop: DEFAULT_SHOP });
    expect(text).toMatch(/^Guitarra Lutiê\n/);
    expect(text).toContain("Cores por peça");
    expect(text).not.toMatch(/R\$|preço|consultar|total/i);
  });
});
