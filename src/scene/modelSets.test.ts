import { describe, expect, it } from "vitest";
import { DEFAULT_DESIGN } from "../design/defaults";
import { getModelSetIds, hasHollowModel } from "../models/availability";
import type { ManifestModelSet, Manifest } from "../models/manifest";
import { mergeAssembly } from "./useModelSets";

const manifest = (...ids: string[]): Manifest => ({
  version: 1,
  modelSets: Object.fromEntries(ids.map((id) => [id, {} as ManifestModelSet])),
  engravedNameArea: { center: [0, 0, 0], length: 1, width: 1 },
});
const M = manifest("body-xplorer", "body-xplorer-hollow", "whammy-xplorer", "body-warlock");

describe("getModelSetIds", () => {
  it("prefers the body's own whammy and falls back to the common one", () => {
    const design = { ...DEFAULT_DESIGN, body: "xplorer" as const };
    expect(getModelSetIds(design, M).whammy).toBe("whammy-xplorer");
    expect(getModelSetIds({ ...design, whammy: false }, M).whammy).toBe("no-whammy");
    expect(getModelSetIds({ ...design, body: "warlock" }, M).whammy).toBe("whammy");
  });

  it("hollow takes no plate; without a hollow model, shows the solid one", () => {
    const design = { ...DEFAULT_DESIGN, whammy: false, fill: "hollow" as const };
    expect(getModelSetIds({ ...design, body: "xplorer" }, M)).toMatchObject({
      body: "body-xplorer-hollow",
      whammy: null,
    });
    expect(getModelSetIds({ ...design, body: "warlock" }, M)).toMatchObject({
      body: "body-warlock",
      whammy: "no-whammy",
    });
    expect(hasHollowModel(null, "xplorer")).toBe(false);
  });
});

describe("cavaquinho body", () => {
  const M = manifest(
    "body-xplorer",
    "body-xplorer-mini",
    "body-xplorer-mini-hollow",
    "body-marceline",
  );
  const design = { ...DEFAULT_DESIGN, size: "cavaquinho" as const, whammy: false };

  it("uses its own file, with no plate to fit", () => {
    const xplorer = { ...design, body: "xplorer" as const };
    expect(getModelSetIds(xplorer, M)).toMatchObject({ body: "body-xplorer-mini", whammy: null });
    expect(getModelSetIds({ ...xplorer, fill: "hollow" }, M).body).toBe("body-xplorer-mini-hollow");
    expect(getModelSetIds({ ...xplorer, size: "guitar" }, M).body).toBe("body-xplorer");
  });

  it("borrows the guitar's while there is no file", () => {
    expect(getModelSetIds({ ...design, body: "marceline" }, M)).toMatchObject({
      body: "body-marceline",
      whammy: "no-whammy",
    });
  });
});

describe("mergeAssembly", () => {
  const before = { base: "base", body: "strat", headstock: "h1", whammy: "w" };

  it("swaps everything at once and accepts an empty slot", () => {
    expect(mergeAssembly(before, ["base", "warlock", null, null])).toEqual({
      base: "base",
      body: "warlock",
      headstock: null,
      whammy: null,
    });
  });

  it("keeps the old body's whammy when the new body is missing", () => {
    expect(mergeAssembly(before, ["base", undefined, "h2", "w-warlock"])).toMatchObject({
      body: "strat",
      headstock: "h2",
      whammy: "w",
    });
  });

  it("keeps the old whammy only on the same body when the new one is missing", () => {
    expect(mergeAssembly(before, ["base", "strat", "h1", undefined]).whammy).toBe("w");
    expect(mergeAssembly(before, ["base", "warlock", "h1", undefined]).whammy).toBeNull();
  });
});
