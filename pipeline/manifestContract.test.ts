import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NodeIO, getBounds } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { withShortNeck } from "../src/models/shortNeck";
import { loadModelSet } from "../src/scene/loader";
import { getModelSetIds } from "../src/models/availability";
import type { Manifest } from "../src/models/manifest";
import { DEFAULT_DESIGN } from "../src/design/defaults";
import type { BodyId, Design, HeadstockId } from "../src/design/types";

/**
 * The page reads the manifest with a bare `as Manifest` and no checks: a field, model set or part
 * renamed on one side only gets past the compiler. Files, sizes, nodes and groups are covered in
 * models.test.ts.
 */
const MODELS_DIR = join(import.meta.dirname, "../public/models");
const raw: unknown = JSON.parse(readFileSync(join(MODELS_DIR, "manifest.json"), "utf8"));
const original = raw as Manifest;
const M = withShortNeck(original);

const anyNumber = expect.any(Number);
const anyVector = [anyNumber, anyNumber, anyNumber];

describe("manifest format", () => {
  it("has only the contract fields, with the right types", () => {
    expect(raw).toStrictEqual({
      version: 1,
      modelSets: expect.any(Object),
      engravedNameArea: { center: anyVector, length: anyNumber, width: anyNumber },
    });
  });

  it.each(Object.entries(original.modelSets))("%s follows the contract", (_, modelSet) => {
    expect(modelSet).toStrictEqual({
      file: expect.stringMatching(/^[a-z-]+\.glb$/),
      bytes: anyNumber,
      triangles: anyNumber,
      approximate: expect.any(Boolean),
      bounds: { min: anyVector, max: anyVector },
      meshes: expect.any(Array),
    });
    expect(modelSet.meshes.length).toBeGreaterThan(0);
    for (const mesh of modelSet.meshes) {
      expect(mesh).toStrictEqual({
        name: expect.any(String),
        group: expect.any(String),
        printAxis: anyVector,
        bedNormal: mesh.bedNormal === null ? null : anyVector,
        // `shiftY` only appears in shortNeck.ts; `fret`, only on the neck frets.
        ...(mesh.group === "frets" && { fret: expect.toBeOneOf([0, 1, 2, 3, 4]) }),
      });
    }
  });
});

/** The public sets, spelled out: `getModelSetIds` silently replaces a missing model set with a similar one. */
const BODY_SETS: Record<
  BodyId,
  [solid: string, hollow: string, withWhammy: string, withoutWhammy: string]
> = {
  stratocaster: ["body-stratocaster", "body-stratocaster-hollow", "whammy", "no-whammy"],
  xplorer: ["body-xplorer", "body-xplorer-hollow", "whammy-xplorer", "no-whammy-xplorer"],
  "les-paul": ["body-les-paul", "body-les-paul-hollow", "whammy-les-paul", "no-whammy-les-paul"],
  warlock: ["body-warlock", "body-warlock-hollow", "whammy-warlock", "no-whammy-warlock"],
  marceline: ["body-marceline", "body-marceline-hollow", "whammy-marceline", "no-whammy-marceline"],
};
/** Bodies with their own cavaquinho file. The others borrow the guitar's body. */
const MINI_BODY_SETS: Partial<Record<BodyId, [solid: string, hollow: string]>> = {
  stratocaster: ["body-stratocaster-mini", "body-stratocaster-mini-hollow"],
  xplorer: ["body-xplorer-mini", "body-xplorer-mini-hollow"],
  "les-paul": ["body-les-paul-mini", "body-les-paul-mini-hollow"],
  warlock: ["body-warlock-mini", "body-warlock-mini-hollow"],
};
const HEADSTOCK_SETS: Record<HeadstockId, [guitar: string, cavaquinho: string]> = {
  stratocaster: ["headstock-stratocaster", "headstock-stratocaster-short"],
  xplorer: ["headstock-xplorer", "headstock-xplorer-short"],
  "les-paul": ["headstock-les-paul", "headstock-les-paul-short"],
  warlock: ["headstock-warlock", "headstock-warlock-short"],
  marceline: ["headstock-marceline", "headstock-marceline-short"],
};

describe("model sets the page requests", () => {
  const bodies = Object.entries(BODY_SETS) as [BodyId, [string, string, string, string]][];
  const headstockCases = [
    [null, [null, null]],
    ...(Object.entries(HEADSTOCK_SETS) as [HeadstockId, [string, string]][]),
  ] as const;

  it.each(bodies)(
    "%s has them all, in any combination",
    (body, [solid, hollow, withWhammy, withoutWhammy]) => {
      for (const [headstock, [longSet, shortSet]] of headstockCases)
        for (const size of ["guitar", "cavaquinho"] as const)
          for (const fill of ["solid", "hollow"] as const)
            for (const whammy of [true, false]) {
              const changes = { body, headstock, size, fill, whammy };
              const design: Design = { ...DEFAULT_DESIGN, ...changes };
              const requestedSets = getModelSetIds(design, M);
              const isCavaquinho = size === "cavaquinho";
              const isHollow = fill === "hollow";
              const mini = isCavaquinho ? MINI_BODY_SETS[body] : undefined;
              const [solidBody, hollowBody] = mini ?? [solid, hollow];
              expect(requestedSets, JSON.stringify(changes)).toEqual({
                base: isCavaquinho ? "base-short" : "base",
                body: isHollow ? hollowBody : solidBody,
                headstock: isCavaquinho ? shortSet : longSet,
                whammy: isHollow || mini ? null : whammy ? withWhammy : withoutWhammy,
              });
              for (const id of Object.values(requestedSets))
                if (id !== null) expect(Object.keys(M.modelSets)).toContain(id);
            }
    },
  );

  // The plain plate is left for the bodies without a cavaquinho file: the page never shows it on
  // the other four, whose solid guitar always has a whammy.
  it("are all the ones in the manifest", () => {
    const requestedSets = [
      "base",
      "base-short",
      ...Object.values(BODY_SETS).flat(),
      ...Object.values(MINI_BODY_SETS).flat(),
      ...Object.values(HEADSTOCK_SETS).flat(),
    ];
    expect(Object.keys(M.modelSets).toSorted()).toEqual(requestedSets.toSorted());
  });
});

/** How far the upper parts drop on the cavaquinho, in mm: the plain section is 75.8 to 261.9. */
const SHORT_NECK_SHIFT = -186.1;
const REMOVED_PARTS = ["flat-plate-extension", "neck-back-extension", "neck-front-extension"];
const SHIFTED_PARTS = [
  "flat-cap",
  "flat-plate-frets",
  "fret-0",
  "fret-1",
  "fret-2",
  "fret-3",
  "fret-4",
  "neck-back-frets",
  "neck-front-frets",
];

describe("part names hardcoded in the source", () => {
  const sortedNames = (list: { name: string }[]) => list.map((m) => m.name).toSorted();
  const base = original.modelSets.base!;
  const shortSet = M.modelSets["base-short"]!;

  it("the short neck drops the plain section and moves down only what is above it", () => {
    const keptNames = new Set(sortedNames(shortSet.meshes));
    expect(sortedNames(base.meshes).filter((name) => !keptNames.has(name))).toEqual(REMOVED_PARTS);
    const shiftedMeshes = shortSet.meshes.filter((m) => m.shiftY !== undefined);
    expect(sortedNames(shiftedMeshes)).toEqual(SHIFTED_PARTS);
    for (const { name, shiftY: offsetY } of shiftedMeshes)
      expect(offsetY, name).toBeCloseTo(SHORT_NECK_SHIFT, 3);
  });

  it("in the GLB, those really are the parts above the plain section", async () => {
    await MeshoptDecoder.ready;
    const doc = await new NodeIO()
      .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
      .registerDependencies({ "meshopt.decoder": MeshoptDecoder })
      .read(join(MODELS_DIR, base.file));
    const above = doc
      .getRoot()
      .listNodes()
      .filter((node) => node.getMesh() && getBounds(node).min[1]! > 261)
      .map((node) => node.getName());
    expect(above.toSorted()).toEqual(SHIFTED_PARTS);
  });
});

describe("loader with the real files", () => {
  beforeAll(() => {
    vi.stubGlobal("fetch", async (url: string) => {
      return new Response(readFileSync(join(MODELS_DIR, url.split("models/")[1]!)));
    });
  });
  afterAll(() => void vi.unstubAllGlobals());

  const heights = async (id: string) =>
    Object.fromEntries(
      (await loadModelSet(id)).parts.map(({ id: part, bounds }) => [
        part.split("/")[1]!,
        [bounds.min.y, bounds.max.y] as const,
      ]),
    );

  it.each(Object.keys(M.modelSets))("assembles %s", async (id) => {
    const { parts } = await loadModelSet(id);
    expect(parts.length).toBeGreaterThan(0);
    for (const part of parts) expect(part.bounds.isEmpty(), part.id).toBe(false);
  });

  it.each(["base", "base-short"])(
    "%s hides only the flat cap when there is a headstock",
    async (id) => {
      const { parts } = await loadModelSet(id);
      const hiddenParts = parts.filter((p) => p.onlyWithoutHeadstock);
      expect(hiddenParts.map((p) => [p.id, p.key])).toEqual([[`${id}/flat-cap`, "tuners"]]);
    },
  );

  it("the short neck moves the frets and the neck end down and leaves the controls in place", async () => {
    const [long, short] = [await heights("base"), await heights("base-short")];
    expect(Object.keys(short).toSorted()).toEqual(Object.keys(long).toSorted());
    for (const part of ["fret-0", "fret-1", "fret-2", "fret-3", "fret-4", "flat-cap"])
      for (const k of [0, 1] as const)
        expect(short[part]![k] - long[part]![k], part).toBeCloseTo(SHORT_NECK_SHIFT, 1);
    for (const part of ["controlPlate", "strumBar", "controls", "buttonBezel", "bottomCap"])
      expect(short[part], part).toEqual(long[part]);
    // The upper half meets the point where the plain section began, and the cap closes its end.
    expect(short.neckFront![0]).toBeCloseTo(long.neckFront![0], 0);
    expect(short["flat-cap"]![0]).toBeCloseTo(short.neckFront![1], 1);
  });

  it.each(Object.values(HEADSTOCK_SETS))(
    "%s moves down as a whole in %s",
    async (longSet, shortSet) => {
      const [before, after] = [await heights(longSet), await heights(shortSet)];
      expect(Object.keys(after)).toEqual(Object.keys(before));
      for (const [part, [min, max]] of Object.entries(before)) {
        expect(after[part]![0] - min, part).toBeCloseTo(SHORT_NECK_SHIFT, 1);
        expect(after[part]![1] - max, part).toBeCloseTo(SHORT_NECK_SHIFT, 1);
      }
    },
  );
});
