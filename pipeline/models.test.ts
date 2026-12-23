import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { NodeIO } from "@gltf-transform/core";
import type { Document, Node } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { beforeAll, describe, expect, it } from "vitest";
import type { Manifest, Vector3Tuple } from "../src/models/manifest";
import { PART_GROUPS } from "../src/design/types";

const MODELS_DIR = join(import.meta.dirname, "../public/models");
const manifest = JSON.parse(readFileSync(join(MODELS_DIR, "manifest.json"), "utf8")) as Manifest;
const recipe = JSON.parse(readFileSync(join(import.meta.dirname, "parts.json"), "utf8")) as {
  modelSets: Record<string, { name: string; group: string }[]>;
};
/** Bodies with a public file; the ones we modeled are tested in approximate/. */
const OFFICIAL_BODIES = ["stratocaster", "xplorer", "les-paul", "warlock", "marceline"];
/** Whammy model set: the body's own if there is one, otherwise the shared one. */
const whammySetFor = (kind: "whammy" | "no-whammy", body: string) =>
  `${kind}-${body}` in manifest.modelSets ? `${kind}-${body}` : kind;
const docs = new Map<string, Document>();

beforeAll(async () => {
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  for (const [name, c] of Object.entries(manifest.modelSets)) {
    docs.set(name, await io.read(join(MODELS_DIR, c.file)));
  }
});

const meshNodesOf = (name: string): Node[] =>
  docs
    .get(name)!
    .getRoot()
    .listNodes()
    .filter((n) => n.getMesh());

/** Bounds in mm: quantized position times the node matrix. */
function bounds(list: Node[]): { min: Vector3Tuple; max: Vector3Tuple } {
  const min: Vector3Tuple = [Infinity, Infinity, Infinity];
  const max: Vector3Tuple = [-Infinity, -Infinity, -Infinity];
  for (const node of list) {
    const m = node.getWorldMatrix();
    for (const prim of node.getMesh()!.listPrimitives()) {
      const positions = prim.getAttribute("POSITION")!;
      const p = [0, 0, 0];
      for (let i = 0; i < positions.getCount(); i++) {
        positions.getElement(i, p);
        for (let k = 0; k < 3; k++) {
          const v = m[k]! * p[0]! + m[4 + k]! * p[1]! + m[8 + k]! * p[2]! + m[12 + k]!;
          min[k] = Math.min(min[k]!, v);
          max[k] = Math.max(max[k]!, v);
        }
      }
    }
  }
  return { min, max };
}

describe("manifest and GLBs", () => {
  it("has every model set in the recipe, with the same parts and groups", () => {
    for (const [name, parts] of Object.entries(recipe.modelSets)) {
      const meshes = manifest.modelSets[name]?.meshes.map((m) => [m.name, m.group]);
      expect(meshes, name).toEqual(parts.map((p) => [p.name, p.group]));
    }
    for (const id of OFFICIAL_BODIES) {
      for (const c of [`body-${id}`, `body-${id}-hollow`, `headstock-${id}`]) {
        expect(manifest.modelSets[c]?.approximate, c).toBe(false);
      }
    }
  });

  it("keeps the control plate and the bottom cap separate", () => {
    const group = (g: string) =>
      manifest.modelSets.base!.meshes.filter((m) => m.group === g).map((m) => m.name);
    expect(group("controlPlate")).toEqual(["neck-front-strum"]);
    expect(group("bottomCap")).toEqual(["bottom-cap"]);
    expect(group("tuners")).toEqual(["flat-cap"]);
  });

  it.each(OFFICIAL_BODIES)("hollow %s is just the outline of the solid body", (id) => {
    const solid = manifest.modelSets[`body-${id}`]!;
    const hollow = manifest.modelSets[`body-${id}-hollow`]!;
    expect(hollow.meshes).toHaveLength(4);
    expect(new Set(hollow.meshes.map((m) => m.group))).toEqual(new Set(["bodyOutline"]));
    for (const k of [0, 1]) {
      expect(Math.abs(hollow.bounds.min[k]! - solid.bounds.min[k]!)).toBeLessThan(1);
      expect(Math.abs(hollow.bounds.max[k]! - solid.bounds.max[k]!)).toBeLessThan(1);
    }
  });

  it.each(Object.keys(manifest.modelSets))("%s matches its file", (name) => {
    const c = manifest.modelSets[name]!;
    const file = join(MODELS_DIR, c.file);
    expect(existsSync(file)).toBe(true);
    expect(statSync(file).size).toBe(c.bytes);
    const names = meshNodesOf(name).map((n) => n.getName());
    expect(names.toSorted()).toEqual(c.meshes.map((m) => m.name).toSorted());
    const triangles = meshNodesOf(name)
      .flatMap((n) => n.getMesh()!.listPrimitives())
      .reduce((s, p) => s + p.getIndices()!.getCount() / 3, 0);
    expect(triangles).toBe(c.triangles);
    const actualBounds = bounds(meshNodesOf(name));
    for (let k = 0; k < 3; k++) {
      expect(Math.abs(actualBounds.min[k]! - c.bounds.min[k]!)).toBeLessThan(0.1);
      expect(Math.abs(actualBounds.max[k]! - c.bounds.max[k]!)).toBeLessThan(0.1);
    }
  });

  it("uses the contract's groups and unit directions", () => {
    for (const m of Object.values(manifest.modelSets).flatMap((c) => c.meshes)) {
      expect(PART_GROUPS).toContain(m.group);
      expect(Math.hypot(...m.printAxis)).toBeCloseTo(1, 3);
      if (m.bedNormal) expect(Math.hypot(...m.bedNormal)).toBeCloseTo(1, 3);
    }
  });

  it("does not mirror: node scale is uniform and positive", () => {
    for (const n of [...docs.keys()].flatMap(meshNodesOf)) {
      const [x, y, z] = n.getScale();
      expect(x).toBeGreaterThan(0);
      expect(y).toBeCloseTo(x, 6);
      expect(z).toBeCloseTo(x, 6);
    }
  });

  it("has five frets, from headstock to body, and the flat cap in its own node", () => {
    const base = manifest.modelSets.base!;
    const frets = base.meshes
      .filter((m) => m.group === "frets")
      .toSorted((a, b) => a.fret! - b.fret!);
    expect(frets.map((m) => m.fret)).toEqual([0, 1, 2, 3, 4]);
    const heights = frets.map(
      (f) => bounds(meshNodesOf("base").filter((n) => n.getName() === f.name)).max[1],
    );
    expect(heights).toEqual(heights.toSorted((a, b) => b - a));
    expect(base.meshes.some((m) => m.name === "flat-cap")).toBe(true);
  });

  it("follows the contract's axes", () => {
    const y = (c: string) => manifest.modelSets[c]!.bounds;
    for (const id of OFFICIAL_BODIES) {
      expect(y(`headstock-${id}`).min[1]).toBeGreaterThan(y(`body-${id}`).max[1]);
      // The whammy is on the viewer's right.
      expect(y(whammySetFor("whammy", id)).min[0]).toBeGreaterThan(0);
    }
    const strumBar = bounds(meshNodesOf("base").filter((n) => n.getName() === "strum-bar"));
    expect(Math.abs(strumBar.min[0] + strumBar.max[0])).toBeLessThan(0.5);
    expect(Math.abs(strumBar.min[1] + strumBar.max[1])).toBeLessThan(0.5);
  });

  it.each(OFFICIAL_BODIES)("%s fits the loading limits", (id) => {
    const swappableSets = [`body-${id}`, `headstock-${id}`, whammySetFor("whammy", id)];
    for (const n of [...swappableSets, `body-${id}-hollow`, whammySetFor("no-whammy", id)]) {
      expect(manifest.modelSets[n]!.bytes, n).toBeLessThanOrEqual(300_000);
    }
    const guitar = ["base", ...swappableSets].map((n) => manifest.modelSets[n]!);
    expect(guitar.reduce((s, c) => s + c.bytes, 0)).toBeLessThanOrEqual(1_500_000);
    expect(guitar.reduce((s, c) => s + c.triangles, 0)).toBeLessThanOrEqual(120_000);
  });
});

describe("assembly validation", () => {
  const { deviations, fits, collisions } = JSON.parse(
    readFileSync(join(import.meta.dirname, "validation.json"), "utf8"),
  ) as {
    deviations: Record<string, { part: { mean: number; p95: number } }>;
    fits: Record<string, { gap: number; matchFraction?: number }>;
    collisions: { a: string; b: string; depth: number }[];
  };

  it("covers every part in the recipe", () => {
    const names = Object.values(recipe.modelSets).flatMap((c) => c.map((m) => m.name));
    expect([...Object.keys(deviations), ...Object.keys(fits)].toSorted()).toEqual(names.toSorted());
  });

  it("no part is left loose", () => {
    expect(Object.entries(fits).filter(([, e]) => e.gap > 0.5)).toEqual([]);
  });

  it("has no collision deeper than 0.3 mm", () => {
    // Comes from the STLs: the inner tabs of the two plates touch in a corner the body hides.
    const isKnownCollision = ({ a, b }: { a: string; b: string }) =>
      (a === "marceline-front-right" && b === "marceline-back-right") ||
      // The strip that closes the front between the two halves runs into them, in the same color.
      (/-mini-front-(right|left)$/.test(a) && b.endsWith("-mini-front-center"));
    expect(collisions.filter((c) => c.depth > 0.3 && !isKnownCollision(c))).toEqual([]);
  });
});
