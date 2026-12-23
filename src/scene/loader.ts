import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Matrix3,
  Vector3,
  type Mesh,
  type Object3D,
} from "three";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { PartGroup } from "../design/types";
import { MODELS_BASE_URL, downloadModel, loadManifest, releaseModel } from "../models/availability";
import type { ManifestMesh, Vector3Tuple } from "../models/manifest";

/** Only shown when the neck ends without a headstock. */
const FLAT_CAP = "flat-cap";

export type MaterialKey = PartGroup | `fret-${number}`;

/** One or more GLB meshes with the same material, merged in mm of the assembled guitar. */
export interface Part {
  id: string;
  key: MaterialKey;
  group: PartGroup;
  fret: number | null;
  onlyWithoutHeadstock: boolean;
  geometry: BufferGeometry;
  bounds: Box3;
  /**
   * Extreme points in several directions: enough for framing without going through the vertices.
   */
  points: Vector3Tuple[];
}

export interface ModelSet {
  id: string;
  parts: Part[];
}

const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

function withCache<T>(load: (key: string) => Promise<T>) {
  const cache = new Map<string, Promise<T>>();
  return (key: string): Promise<T> => {
    const cached = cache.get(key);
    if (cached) return cached;
    const promise = load(key);
    cache.set(key, promise);
    // Failures are not kept: the next attempt downloads again.
    promise.catch(() => cache.delete(key));
    return promise;
  };
}

/** The meshes, merged and ready to draw; each set is downloaded only once. */
export const loadModelSet = withCache(async (id: string): Promise<ModelSet> => {
  const modelSet = (await loadManifest()).modelSets[id];
  if (!modelSet) throw new Error(`Model set "${id}" is not in the manifest`);
  const { scene } = await gltf.parseAsync(await downloadModel(modelSet.file), MODELS_BASE_URL);
  parsedFiles.add(modelSet.file);
  releaseModel(modelSet.file);
  return assembleModelSet(id, scene, modelSet.meshes);
});

const parsedFiles = new Set<string>();
export const isModelParsed = (file: string): boolean => parsedFiles.has(file);

/** GLTFLoader replaces spaces and strips reserved characters from names. */
const normalizeNodeName = (name: string) => name.replaceAll(/\s/g, "_").replaceAll(/[[\].:/]/g, "");

function assembleModelSet(id: string, scene: Object3D, meshes: ManifestMesh[]): ModelSet {
  for (const { name, shiftY: offsetY } of meshes)
    if (offsetY) scene.getObjectByName(normalizeNodeName(name))!.position.y += offsetY;
  scene.updateMatrixWorld(true);
  const pieces = new Map<string, { meshEntry: ManifestMesh; mesh: Mesh }[]>();
  for (const meshEntry of meshes) {
    const node = scene.getObjectByName(normalizeNodeName(meshEntry.name));
    if (!node) throw new Error(`"${meshEntry.name}" is not in "${id}"`);
    const key =
      meshEntry.name === FLAT_CAP
        ? FLAT_CAP
        : meshEntry.fret === undefined
          ? meshEntry.group
          : `fret-${meshEntry.fret}`;
    const list = pieces.get(key) ?? [];
    node.traverse((child) => {
      if ((child as Mesh).isMesh) list.push({ meshEntry, mesh: child as Mesh });
    });
    pieces.set(key, list);
  }

  const parts = [...pieces].map(([key, list]): Part => {
    const { group, fret } = list[0]!.meshEntry;
    const geometry = mergeMeshes(list);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return {
      id: `${id}/${key}`,
      key: fret === undefined ? group : `fret-${fret}`,
      group,
      fret: fret ?? null,
      onlyWithoutHeadstock: key === FLAT_CAP,
      geometry,
      bounds: geometry.boundingBox!,
      points: findExtremePoints(geometry),
    };
  });
  // The original geometries never reached the GPU; the garbage collector takes care of them.
  return { id, parts };
}

/**
 * Merges the meshes with the node transforms applied. That way `position` is already the assembled
 * guitar in mm, without the quantization scale, and each piece's print axis goes in as an
 * attribute.
 */
function mergeMeshes(pieces: { meshEntry: ManifestMesh; mesh: Mesh }[]): BufferGeometry {
  let [vertexCount, indices] = [0, 0];
  for (const { mesh } of pieces) {
    if (!mesh.geometry.attributes.normal) mesh.geometry.computeVertexNormals();
    const total = mesh.geometry.attributes.position!.count;
    vertexCount += total;
    indices += mesh.geometry.index?.count ?? total;
  }

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Int16Array(vertexCount * 3);
  const axes = new Int8Array(vertexCount * 4);
  const bedNormals = new Int8Array(vertexCount * 4);
  const indexArray = vertexCount > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);

  const v = new Vector3();
  const heights = new Float64Array(vertexCount);
  const normalMatrix = new Matrix3();
  let [start, cursor] = [0, 0];
  for (const { meshEntry, mesh } of pieces) {
    const { position, normal } = mesh.geometry.attributes;
    normalMatrix.getNormalMatrix(mesh.matrixWorld);
    const axis = v
      .set(...meshEntry.printAxis)
      .normalize()
      .multiplyScalar(127)
      .toArray();
    const bedNormal = v
      .set(...(meshEntry.bedNormal ?? [0, 0, 0]))
      .normalize()
      .multiplyScalar(127)
      .toArray();
    let bedHeight = -Infinity;
    // Math written out, without Vector3: there are tens of thousands of vertices, and phones feel
    // it.
    const m = mesh.matrixWorld.elements;
    const n = normalMatrix.elements;
    const [ex, ey, ez] = axis;
    const [mx, my, mz] = bedNormal;
    for (let i = 0; i < position!.count; i++) {
      const p = (start + i) * 3;
      const q = (start + i) * 4;
      let [x, y, z] = [position!.getX(i), position!.getY(i), position!.getZ(i)];
      positions[p] = m[0]! * x + m[4]! * y + m[8]! * z + m[12]!;
      positions[p + 1] = m[1]! * x + m[5]! * y + m[9]! * z + m[13]!;
      positions[p + 2] = m[2]! * x + m[6]! * y + m[10]! * z + m[14]!;
      [x, y, z] = [normal!.getX(i), normal!.getY(i), normal!.getZ(i)];
      const nx = n[0]! * x + n[3]! * y + n[6]! * z;
      const ny = n[1]! * x + n[4]! * y + n[7]! * z;
      const nz = n[2]! * x + n[5]! * y + n[8]! * z;
      const inverseLength = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      normals[p] = nx * inverseLength * 32767;
      normals[p + 1] = ny * inverseLength * 32767;
      normals[p + 2] = nz * inverseLength * 32767;
      axes[q] = ex;
      axes[q + 1] = ey;
      axes[q + 2] = ez;
      bedNormals[q] = mx;
      bedNormals[q + 1] = my;
      bedNormals[q + 2] = mz;
      const height = (positions[p]! * mx + positions[p + 1]! * my + positions[p + 2]! * mz) / 127;
      heights[start + i] = height;
      if (height > bedHeight) bedHeight = height;
    }
    // Only what lies on the lowest plane of the print touched the bed: a recess parallel to it gets
    // no grain.
    for (let i = start; i < start + position!.count; i++)
      bedNormals[i * 4 + 3] = heights[i]! > bedHeight - BED_TOLERANCE ? 127 : 0;
    const source = mesh.geometry.index;
    const total = source?.count ?? position!.count;
    // A negative scale flips the face; the vertex order has to follow.
    const isMirrored = mesh.matrixWorld.determinant() < 0;
    for (let i = 0; i < total; i++) {
      const step = isMirrored && i % 3 !== 0 ? (i % 3 === 1 ? i + 1 : i - 1) : i;
      indexArray[cursor++] = start + (source ? source.getX(step) : step);
    }
    start += position!.count;
  }

  return new BufferGeometry()
    .setAttribute("position", new BufferAttribute(positions, 3))
    .setAttribute("normal", new BufferAttribute(normals, 3, true))
    .setAttribute("aAxis", new BufferAttribute(axes, 4, true))
    .setAttribute("aBed", new BufferAttribute(bedNormals, 4, true))
    .setIndex(new BufferAttribute(indexArray, 1));
}

/** Slack for the quantization of the positions, in mm. */
const BED_TOLERANCE = 0.15;

/** 26 directions: faces, edges and corners of a cube. */
const DIRECTIONS: Vector3Tuple[] = [];
for (const x of [-1, 0, 1])
  for (const y of [-1, 0, 1])
    for (const z of [-1, 0, 1]) if (x || y || z) DIRECTIONS.push([x, y, z]);

function findExtremePoints(geometry: BufferGeometry): Vector3Tuple[] {
  const p = geometry.attributes.position!.array;
  const indices = DIRECTIONS.map(([x, y, z]) => {
    let [max, indexArray] = [-Infinity, 0];
    for (let i = 0; i < p.length; i += 3) {
      const reach = p[i]! * x + p[i + 1]! * y + p[i + 2]! * z;
      if (reach > max) {
        max = reach;
        indexArray = i;
      }
    }
    return indexArray;
  });
  return [...new Set(indices)].map((i) => [p[i]!, p[i + 1]!, p[i + 2]!]);
}
