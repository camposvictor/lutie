import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Manifest, ManifestModelSet } from "./src/models/manifest";
import { MANIFEST, OVERLAY, buildManifest, copyLayers, mergeManifests } from "./vite.shared";

const modelSet = (file: string, bytes: number, meshes: string[] = []): ManifestModelSet => ({
  file,
  bytes,
  triangles: 1,
  approximate: false,
  bounds: { min: [0, 0, 0], max: [1, 1, 1] },
  meshes: meshes.map((name) => ({
    name,
    group: "bodyFront",
    printAxis: [0, 0, 1],
    bedNormal: null,
  })),
});
const manifest = (modelSets: Manifest["modelSets"]): Manifest => ({
  version: 1,
  modelSets,
  engravedNameArea: { center: [0, 0, 0], length: 1, width: 1 },
});

describe("mergeManifests", () => {
  const base = manifest({
    base: { ...modelSet("base.glb", 4, ["a", "b"]), approximate: true },
    whammy: modelSet("whammy.glb", 6),
  });

  it("replaces the whole set, adds new ones and keeps the rest", () => {
    const shopBase = modelSet("base.glb", 9, ["c"]);
    const mini = modelSet("body-x-mini.glb", 3);
    expect(mergeManifests(base, { modelSets: { base: shopBase, "body-x-mini": mini } })).toEqual({
      ...base,
      modelSets: { base: shopBase, whammy: base.modelSets.whammy, "body-x-mini": mini },
    });
  });

  it("does not change what it receives", () => {
    const before = structuredClone(base);
    mergeManifests(base, { modelSets: { base: modelSet("other.glb", 1) } });
    expect(base).toEqual(before);
  });
});

describe("layers", () => {
  let folder: string;
  let layers: string[];
  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), "layers-"));
    layers = [join(folder, "below"), join(folder, "above")];
  });
  afterEach(() => rm(folder, { recursive: true }));

  async function write(layer: number, files: Record<string, string | object>) {
    for (const [file, content] of Object.entries(files)) {
      const path = join(layers[layer]!, file);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, typeof content === "string" ? content : JSON.stringify(content));
    }
  }
  const below = {
    "404.html": "below",
    "fonts/a.txt": "font",
    "models/base.glb": "old!",
    "models/whammy.glb": "whammy",
    [MANIFEST]: manifest({
      base: modelSet("base.glb", 4),
      whammy: modelSet("whammy.glb", 6),
    }),
  };

  it("publishes both layers, the top one winning, with a single manifest", async () => {
    await write(0, below);
    await write(1, {
      "404.html": "above",
      "models/base.glb": "new base",
      "models/body-x-mini.glb": "abc",
      [OVERLAY]: {
        modelSets: { base: modelSet("base.glb", 8), "body-x-mini": modelSet("body-x-mini.glb", 3) },
      },
    });
    const out = join(folder, "dist");
    await copyLayers(layers, out);
    const read = (file: string) => readFile(join(out, file), "utf8");
    expect(await read("404.html")).toBe("above");
    expect(await read("fonts/a.txt")).toBe("font");
    expect(await read("models/base.glb")).toBe("new base");
    const { modelSets } = JSON.parse(await read(MANIFEST)) as Manifest;
    expect(Object.keys(modelSets)).toEqual(["base", "whammy", "body-x-mini"]);
    expect(modelSets.base!.bytes).toBe(8);
    expect(await readdir(join(out, "models"))).not.toContain("manifest.overlay.json");
  });

  it("refuses a model that came without its manifest entry", async () => {
    await write(0, below);
    await write(1, { "models/base.glb": "new base" });
    await expect(buildManifest(layers)).rejects.toThrow("base.glb has 8 bytes");
  });

  it("refuses a manifest entry that came without its model", async () => {
    await write(0, below);
    await write(1, { [OVERLAY]: { modelSets: { sg: modelSet("body-sg.glb", 3) } } });
    await expect(buildManifest(layers)).rejects.toThrow("body-sg.glb is in no layer");
  });
});

it("the published models and their manifest fit together", async () => {
  const { modelSets } = await buildManifest([join(import.meta.dirname, "public")]);
  expect(modelSets).toHaveProperty("base");
});
