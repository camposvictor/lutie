import type { Manifest } from "./manifest";

/** The plain middle section of the neck, which the cavaquinho lacks. */
const EXTENSION_PARTS: ReadonlySet<string> = new Set([
  "neck-front-extension",
  "neck-back-extension",
  "flat-plate-extension",
]);
/** Where that section starts and ends on the neck face, in mm. */
const EXTENSION_START = 75.8;
const EXTENSION_END = 261.9;
/** What is above it moves down until it meets the controls part. */
const OFFSET_Y = EXTENSION_START - EXTENSION_END;
const ABOVE_EXTENSION = /^(neck-(front|back)-frets|flat-plate-frets|flat-cap|fret-\d)$/;

export const toShortNeckId = (id: string) => `${id}-short`;

/**
 * Adds the cavaquinho's base and headstocks, assembled from the guitar's own files. About 50 cm
 * from end to end.
 */
export function withShortNeck(manifest: Manifest): Manifest {
  const { base, ...others } = manifest.modelSets;
  if (!base) return manifest;
  const modelSets = { ...manifest.modelSets };
  modelSets[toShortNeckId("base")] = {
    ...base,
    meshes: base.meshes
      .filter((m) => !EXTENSION_PARTS.has(m.name))
      .map((m) => (ABOVE_EXTENSION.test(m.name) ? { ...m, shiftY: OFFSET_Y } : m)),
  };
  for (const [id, modelSet] of Object.entries(others))
    if (id.startsWith("headstock-"))
      modelSets[toShortNeckId(id)] = {
        ...modelSet,
        meshes: modelSet.meshes.map((m) => ({ ...m, shiftY: OFFSET_Y })),
      };
  return { ...manifest, modelSets };
}
