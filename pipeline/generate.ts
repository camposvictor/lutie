/**
 * Generates the assembled GLBs and the manifest.
 *
 *   node pipeline/generate.ts --parts "<c. Polybar Max Builds>" [--out <dir>] [--work <dir>] [--layer <dir>] [--skip-trim]
 *
 * --parts is the Three Pieces kit. The Mini kit is found next to it ("../b. Polybar Mini Builds") and
 * the Vampire files, for the Marceline body, three levels up, in "corpos-extra/Vampire": those are the
 * relative paths in the `kit` fields of parts.json. THIRD_PARTY.md says where to download them.
 *
 * --skip-trim reuses the .f32 files trim.py already left in --work.
 * --sets a,b generates only those and keeps the manifest's other model sets as they are.
 * Everything is written to a temporary file and renamed, because the app may be reading the folder.
 *
 * Beforehand, once: `uv run pipeline/register.py ...`, which computes assembly.json.
 *
 * Units: quantization stores positions as normalized integers and puts scale and translation on
 * each mesh's node. The raw `position` attribute is NOT in mm; `modelMatrix * position` is, as long
 * as nothing above the node is scaled.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { Document, NodeIO, getBounds } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { quantize, reorder } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import type { PartGroup } from "../src/design/types.ts";
import type {
  ManifestModelSet,
  ManifestMesh,
  Manifest,
  Vector3Tuple,
} from "../src/models/manifest.ts";

interface PartConfig {
  name: string;
  group: PartGroup;
  fret?: 0 | 1 | 2 | 3 | 4;
  /** Print direction once assembled, for files whose own +Z is not the one they are printed in. */
  printDirection?: Vector3Tuple;
}
interface Pose {
  rotation: [Vector3Tuple, Vector3Tuple, Vector3Tuple];
}

/** Maximum simplification deviation, in mm. A print layer is about 0.2 mm. */
const MAX_ERROR_MM = 0.012;
/** Faces meeting at a wider angle than this keep the crease. */
const CREASE_COS = Math.cos((35 * Math.PI) / 180);

const SCRIPT_DIR = import.meta.dirname;
const { values: options } = parseArgs({
  options: {
    parts: { type: "string" },
    /** Folder with a layer over the public models: generates only its sets, into its own `models`. */
    layer: { type: "string" },
    out: { type: "string" },
    work: { type: "string", default: join(tmpdir(), "polybar-trim") },
    sets: { type: "string", default: "" },
    "skip-trim": { type: "boolean", default: false },
  },
});

const OUTPUT_DIR = options.out ?? join(options.layer ?? join(SCRIPT_DIR, "../public"), "models");
const readJson = <T>(name: string, dir = SCRIPT_DIR): T =>
  JSON.parse(readFileSync(join(dir, name), "utf8")) as T;
const config = readJson<{ modelSets: Record<string, PartConfig[]> }>("parts.json", options.layer);
const assembly = readJson<{ parts: Record<string, Pose> }>("assembly.json");
if (options.layer)
  Object.assign(assembly.parts, readJson<typeof assembly>("assembly.json", options.layer).parts);

interface StretchSpan {
  from: number;
  to: number;
  /** How much the section between `from` and `to` grows in Y. */
  stretch: number;
  /** How far the part already moves up because of the ones below it. */
  shiftBefore?: number;
}
/**
 * This neck is longer than the official one. Four parts grow along a section of constant
 * profile; the `shiftedParts` and every headstock just move up by `total`. The poses in assembly.json
 * and the validation keep the official measurements.
 */
const neckStretch = readJson<{
  total: number;
  spans: Record<string, StretchSpan>;
  shiftedParts: string[];
}>("stretch.json");

function stretchNeck(modelSet: string, name: string, corners: Float32Array) {
  const cut = neckStretch.spans[name];
  const movesUp = modelSet.startsWith("headstock-") || neckStretch.shiftedParts.includes(name);
  if (!cut && !movesUp) return;
  for (let i = 1; i < corners.length; i += 3) {
    const y = corners[i]!;
    corners[i] = cut
      ? y +
        (cut.shiftBefore ?? 0) +
        cut.stretch * Math.min(1, Math.max(0, (y - cut.from) / (cut.to - cut.from)))
      : y + neckStretch.total;
  }
}

/** Merges corners at the same position and drops degenerate triangles. */
function weldVertices(corners: Float32Array): { pos: Float32Array; ind: Uint32Array } {
  const indexByKey = new Map<string, number>();
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < corners.length; i += 9) {
    const triangle = [0, 3, 6].map((k) => {
      const p = [corners[i + k]!, corners[i + k + 1]!, corners[i + k + 2]!];
      const key = p.map((v) => Math.round(v * 1000)).join();
      let j = indexByKey.get(key);
      if (j === undefined) {
        j = positions.length / 3;
        indexByKey.set(key, j);
        positions.push(...p);
      }
      return j;
    });
    if (triangle[0] !== triangle[1] && triangle[1] !== triangle[2] && triangle[0] !== triangle[2])
      indices.push(...triangle);
  }
  return { pos: new Float32Array(positions), ind: new Uint32Array(indices) };
}

/** Per-corner normals: area- and angle-weighted mean of the adjacent faces within 35 degrees. */
function withNormals(positions: Float32Array, indices: Uint32Array) {
  const triangleCount = indices.length / 3;
  const face = new Float64Array(triangleCount * 3);
  const weight = new Float64Array(indices.length);
  const cornersByVertex = new Map<number, number[]>();
  const p = (v: number): Vector3Tuple => [
    positions[v * 3]!,
    positions[v * 3 + 1]!,
    positions[v * 3 + 2]!,
  ];
  const subtract = (a: Vector3Tuple, b: Vector3Tuple): Vector3Tuple => [
    a[0] - b[0],
    a[1] - b[1],
    a[2] - b[2],
  ];
  for (let f = 0; f < triangleCount; f++) {
    const v = [p(indices[f * 3]!), p(indices[f * 3 + 1]!), p(indices[f * 3 + 2]!)] as const;
    const a = subtract(v[1], v[0]);
    const b = subtract(v[2], v[0]);
    const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const area = Math.hypot(...n) || 1e-12;
    for (let k = 0; k < 3; k++) {
      face[f * 3 + k] = n[k]! / area;
      const e1 = subtract(v[(k + 1) % 3]!, v[k]!);
      const e2 = subtract(v[(k + 2) % 3]!, v[k]!);
      const cos =
        (e1[0] * e2[0] + e1[1] * e2[1] + e1[2] * e2[2]) /
        (Math.hypot(...e1) * Math.hypot(...e2) || 1e-12);
      weight[f * 3 + k] = Math.acos(Math.max(-1, Math.min(1, cos))) * area;
      const vertex = indices[f * 3 + k]!;
      const list = cornersByVertex.get(vertex);
      if (list) list.push(f * 3 + k);
      else cornersByVertex.set(vertex, [f * 3 + k]);
    }
  }
  const indexByKey = new Map<string, number>();
  const splitPositions: number[] = [];
  const splitNormals: number[] = [];
  const splitIndices = new Uint32Array(indices.length);
  for (let c = 0; c < indices.length; c++) {
    const f = Math.floor(c / 3) * 3;
    const sum = [0, 0, 0];
    for (const o of cornersByVertex.get(indices[c]!)!) {
      const g = Math.floor(o / 3) * 3;
      const cos = face[f]! * face[g]! + face[f + 1]! * face[g + 1]! + face[f + 2]! * face[g + 2]!;
      if (cos >= CREASE_COS) for (let k = 0; k < 3; k++) sum[k]! += face[g + k]! * weight[o]!;
    }
    const m = Math.hypot(...sum);
    const n = m > 1e-9 ? sum.map((v) => v / m) : [face[f]!, face[f + 1]!, face[f + 2]!];
    const key = `${indices[c]},${n.map((v) => Math.round(v * 500)).join()}`;
    let j = indexByKey.get(key);
    if (j === undefined) {
      j = splitPositions.length / 3;
      indexByKey.set(key, j);
      splitPositions.push(...p(indices[c]!));
      splitNormals.push(...n);
    }
    splitIndices[c] = j;
  }
  return {
    pos: new Float32Array(splitPositions),
    nor: new Float32Array(splitNormals),
    ind: splitIndices,
  };
}

const round = (v: number) => Math.round(v * 100) / 100;

function writeAtomically(filePath: string, data: string | Uint8Array) {
  const tempPath = `${filePath}.tmp-${process.pid}`;
  writeFileSync(tempPath, data);
  renameSync(tempPath, filePath);
}

function printDirections({
  name,
  printDirection,
}: PartConfig): Pick<ManifestMesh, "printAxis" | "bedNormal"> {
  // The STL's +Z is the print direction: once assembled, the third column of the rotation.
  const axis =
    printDirection ??
    (assembly.parts[name]!.rotation.map(
      (row) => Math.round(row[2] * 1e4) / 1e4 + 0,
    ) as Vector3Tuple);
  return { printAxis: axis, bedNormal: axis.map((v) => -v + 0) as Vector3Tuple };
}

async function generateModelSet(
  name: string,
  parts: PartConfig[],
  partsDir: string,
): Promise<ManifestModelSet> {
  const doc = new Document();
  doc.getRoot().getAsset().copyright =
    "Three Pieces Controllers, CC BY-NC-SA 4.0; malhas modificadas";
  const buffer = doc.createBuffer();
  const scene = doc.createScene(name);
  const min: Vector3Tuple = [Infinity, Infinity, Infinity];
  const max: Vector3Tuple = [-Infinity, -Infinity, -Infinity];
  let triangles = 0;
  for (const part of parts) {
    const raw = readFileSync(join(partsDir, `${part.name}.f32`));
    const corners = new Float32Array(
      raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength),
    );
    stretchNeck(name, part.name, corners);
    const { pos: positions, ind: indices } = weldVertices(corners);
    const [simplified] = MeshoptSimplifier.simplify(indices, positions, 3, 0, MAX_ERROR_MM, [
      "ErrorAbsolute",
    ]);
    const m = withNormals(positions, simplified);
    triangles += m.ind.length / 3;
    for (let i = 0; i < m.pos.length; i++) {
      min[i % 3] = Math.min(min[i % 3]!, m.pos[i]!);
      max[i % 3] = Math.max(max[i % 3]!, m.pos[i]!);
    }
    const prim = doc
      .createPrimitive()
      .setAttribute(
        "POSITION",
        doc.createAccessor().setType("VEC3").setArray(m.pos).setBuffer(buffer),
      )
      .setAttribute(
        "NORMAL",
        doc.createAccessor().setType("VEC3").setArray(m.nor).setBuffer(buffer),
      )
      .setIndices(doc.createAccessor().setType("SCALAR").setArray(m.ind).setBuffer(buffer));
    scene.addChild(doc.createNode(part.name).setMesh(doc.createMesh(part.name).addPrimitive(prim)));
  }
  await doc.transform(
    reorder({ encoder: MeshoptEncoder, target: "size" }),
    quantize({ quantizePosition: 14, quantizeNormal: 10 }),
  );
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const io = new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ "meshopt.encoder": MeshoptEncoder });
  const file = `${name}.glb`;
  writeAtomically(join(OUTPUT_DIR, file), await io.writeBinary(doc));
  return {
    file,
    bytes: statSync(join(OUTPUT_DIR, file)).size,
    triangles,
    approximate: false,
    bounds: { min: min.map(round) as Vector3Tuple, max: max.map(round) as Vector3Tuple },
    meshes: parts.map((part) => ({
      name: part.name,
      group: part.group,
      ...(part.fret === undefined ? {} : { fret: part.fret }),
      ...printDirections(part),
    })),
  };
}

if (!options["skip-trim"]) {
  if (!options.parts) throw new Error("Missing --parts <c. Polybar Max Builds folder>");
  const args = [
    "run",
    join(SCRIPT_DIR, "trim.py"),
    "--parts",
    options.parts,
    "--out",
    options.work,
    "--sets",
    options.sets,
    ...(options.layer ? ["--layer", options.layer] : []),
  ];
  const r = spawnSync("uv", args, { stdio: "inherit" });
  if (r.status !== 0) throw new Error("trim.py failed");
}
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
mkdirSync(OUTPUT_DIR, { recursive: true });
const requestedSets = options.sets.split(",").filter(Boolean);
const newSets: Manifest["modelSets"] = {};
for (const [name, parts] of Object.entries(config.modelSets)) {
  if (requestedSets.length > 0 && !requestedSets.includes(name)) continue;
  const c = await generateModelSet(name, parts, options.work);
  newSets[name] = c;
  console.log(
    name.padEnd(28),
    String(c.bytes).padStart(8),
    "bytes",
    String(c.triangles).padStart(7),
    "triangles",
  );
}
/**
 * Bodies and headstocks modeled by hand, when the layer brings any. The headstocks leave approximate/ at the official
 * height; here they follow the neck. Comparing with the file's bounds makes the shift repeatable.
 */
async function loadApproximateSets(): Promise<Manifest["modelSets"]> {
  if (!options.layer) return {};
  const file = join(options.layer, "approximate/manifest-partial.json");
  if (!existsSync(file)) return {};
  const { modelSets } = JSON.parse(readFileSync(file, "utf8")) as Manifest;
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
  for (const [name, c] of Object.entries(modelSets)) {
    if (!name.startsWith("headstock-")) continue;
    const { min, max } = c.bounds;
    const target = min[1] + neckStretch.total;
    const glb = join(OUTPUT_DIR, c.file);
    const doc = await io.read(glb);
    const shortfall = target - getBounds(doc.getRoot().listScenes()[0]!).min[1];
    if (Math.abs(shortfall) > 0.05) {
      for (const node of doc.getRoot().listNodes()) {
        const [x, y, z] = node.getTranslation();
        node.setTranslation([x, y + shortfall, z]);
      }
      writeAtomically(glb, await io.writeBinary(doc));
      c.bytes = statSync(glb).size;
    }
    const delta = target - min[1];
    c.bounds = {
      min: [min[0], round(target), min[2]],
      max: [max[0], round(max[1] + delta), max[2]],
    };
  }
  return modelSets;
}

// Read only now: another process may have added model sets while this one was working.
const filePath = join(OUTPUT_DIR, "manifest.json");
const previousSets = existsSync(filePath)
  ? (JSON.parse(readFileSync(filePath, "utf8")) as Manifest).modelSets
  : {};
// Flat face of the extension, between the seams at Y 76.2 and 233.2; margins: 6 mm in Y, 4 mm in X.
const lower = 82.2;
const upper = 227.2 + neckStretch.spans["neck-front-extension"]!.stretch;
const manifest: Manifest = {
  version: 1,
  modelSets: { ...previousSets, ...(await loadApproximateSets()), ...newSets },
  engravedNameArea: {
    center: [0, round((lower + upper) / 2), 0.11],
    length: round(upper - lower),
    width: 30,
  },
};
writeAtomically(filePath, `${JSON.stringify(manifest, null, 2)}\n`);
