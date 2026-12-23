import { describe, expect, it } from "vitest";
import { encodeDesign, decodeDesign } from "../design/shareLink";
import { buildSummaryText } from "../design/summary";
import { INITIAL_DESIGN, DEFAULT_DESIGN } from "../design/defaults";
import { calculatePrice, hasEngravedName } from "../design/rules";
import { TEST_PRICES, TEST_SHOP } from "../design/testShop";
import { createUseDesign } from "./store";
import type { Design } from "../design/types";

const cavaquinho: Design = { ...DEFAULT_DESIGN, size: "cavaquinho", whammy: false };

describe("cavaquinho", () => {
  it("charges as the shop does, with nothing on request", () => {
    const hollow: Design = { ...cavaquinho, headstock: null, fill: "hollow" };
    expect(calculatePrice(hollow, TEST_PRICES)).toMatchObject({
      base: 700,
      total: 700,
      onRequest: [],
    });
    const fullDesign: Design = { ...cavaquinho, frets: "led" };
    expect(calculatePrice(fullDesign, TEST_PRICES)).toMatchObject({ total: 870, onRequest: [] });
  });

  it("has no whammy or name, and both come back with the guitar", () => {
    const store = createUseDesign({ ...INITIAL_DESIGN, engravedName: "Ana" });
    const { update } = store.getState();
    update({ size: "cavaquinho" });
    expect(store.getState().design).toMatchObject({ whammy: false, fill: "solid" });
    expect(hasEngravedName(store.getState().design)).toBe(false);
    update({ whammy: true });
    expect(store.getState().design.whammy).toBe(false);
    update({ size: "guitar" });
    expect(store.getState().design).toMatchObject({ whammy: true, engravedName: "Ana" });
  });

  it("hollow stays hollow when the size changes", () => {
    const store = createUseDesign({ ...cavaquinho, fill: "hollow" });
    store.getState().update({ size: "guitar" });
    expect(store.getState().design).toMatchObject({ fill: "hollow", whammy: false });
  });

  it("round-trips through the link, and old links are still guitars", () => {
    for (const fill of ["solid", "hollow"] as const) {
      const d = { ...cavaquinho, fill };
      expect(decodeDesign(encodeDesign(d))).toEqual(d);
    }
    expect(decodeDesign("1.00.6-1.011")?.size).toBe("guitar");
    expect(decodeDesign("1.00.6-1.0101")).toMatchObject({
      size: "guitar",
      fill: "hollow",
    });
    expect(decodeDesign("1.00.6-1.0112")).toBeNull();
  });

  it("the summary says which product it is", () => {
    expect(buildSummaryText(cavaquinho, { shop: TEST_SHOP })).toContain(
      "Modelo: Cavaquinho, braço curto",
    );
    expect(buildSummaryText(cavaquinho, { shop: TEST_SHOP })).toContain("Cavaquinho: R$ 700");
  });
});
