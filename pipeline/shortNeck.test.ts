import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { DEFAULT_DESIGN } from "../src/design/defaults";
import { withShortNeck } from "../src/models/shortNeck";
import { getModelSetIds } from "../src/models/availability";
import type { Manifest } from "../src/models/manifest";

const original = JSON.parse(
  readFileSync(new URL("../public/models/manifest.json", import.meta.url), "utf8"),
) as Manifest;
const M = withShortNeck(original);

it("the cavaquinho uses the same files, without the plain neck section", () => {
  const { base } = original.modelSets;
  const shortSet = M.modelSets["base-short"]!;
  expect(shortSet.file).toBe(base!.file);
  expect(shortSet.meshes).toHaveLength(base!.meshes.length - 3);
  // The frets, both neck halves, the plate and the end cap move down; the controls stay put.
  expect(shortSet.meshes.filter((m) => m.shiftY)).toHaveLength(9);
  expect(shortSet.meshes.find((m) => m.name === "strum-bar")?.shiftY).toBeUndefined();
});

it("is about 50 cm long", () => {
  const headstock = M.modelSets["headstock-les-paul-short"]!;
  const topY = headstock.bounds.max[1] + headstock.meshes[0]!.shiftY!;
  const length = topY - M.modelSets["body-les-paul"]!.bounds.min[1];
  expect(length).toBeGreaterThan(490);
  expect(length).toBeLessThan(520);
});

it("every requested model set exists, with and without a headstock", () => {
  for (const headstock of ["les-paul", null] as const) {
    const design = { ...DEFAULT_DESIGN, size: "cavaquinho" as const, whammy: false, headstock };
    for (const id of Object.values(getModelSetIds(design, M)))
      if (id) expect(M.modelSets[id], id).toBeDefined();
  }
});
