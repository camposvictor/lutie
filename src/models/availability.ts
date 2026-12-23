import { useEffect, useSyncExternalStore } from "react";
import { BODIES, HEADSTOCKS } from "../design/catalog/parts";
import type { BodyId, Design } from "../design/types";
import { withShortNeck, toShortNeckId } from "./shortNeck";
import type { Manifest } from "./manifest";

/** What public/models contains. No three here, so the interface can import it without the scene. */

export const MODELS_BASE_URL = `${import.meta.env.BASE_URL}models/`;

let request: Promise<Manifest> | null = null;
let loadedManifest: Manifest | null = null;
const listeners = new Set<() => void>();

/** A single request for the whole page. Failures are not cached: the next call tries again. */
export function loadManifest(): Promise<Manifest> {
  request ??= fetchManifest().then(
    (manifest) => {
      loadedManifest = manifest;
      for (const notify of listeners) notify();
      return manifest;
    },
    (error: unknown) => {
      request = null;
      throw error;
    },
  );
  return request;
}

async function fetchManifest(): Promise<Manifest> {
  const response = await fetch(`${MODELS_BASE_URL}manifest.json`);
  if (!response.ok) throw new Error(`manifest.json: HTTP ${response.status}`);
  return withShortNeck((await response.json()) as Manifest);
}

const downloads = new Map<string, Promise<ArrayBuffer>>();

/** The unparsed file. A single request, whether the page or the scene asks first. */
export function downloadModel(file: string, priority?: RequestPriority): Promise<ArrayBuffer> {
  let request = downloads.get(file);
  if (!request) {
    request = fetch(MODELS_BASE_URL + file, { priority: priority }).then((response) => {
      if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
      return response.arrayBuffer();
    });
    downloads.set(file, request);
    // Failures are not cached: the next call downloads again.
    request.catch(() => downloads.delete(file));
  }
  return request;
}

/** Once parsed, the file is no longer needed. */
export const releaseModel = (file: string): void => void downloads.delete(file);

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => void listeners.delete(notify);
};

/** `null` until the manifest arrives, including when the scene gets it on a retry. */
export function useManifest(): Manifest | null {
  useEffect(() => {
    // The scene is what reports the failure.
    loadManifest().catch(() => {});
  }, []);
  return useSyncExternalStore(subscribe, () => loadedManifest);
}

const hasModelSet = (manifest: Manifest | null, id: string) =>
  manifest !== null && Object.hasOwn(manifest.modelSets, id);

const getHollowBodyId = (body: BodyId) => `body-${body}-hollow`;
const getMiniBodyId = (body: BodyId) => `body-${body}-mini`;

/** Whether this body has an outline-only model. Without one, the scene shows the solid body. */
export const hasHollowModel = (manifest: Manifest | null, body: BodyId): boolean =>
  hasModelSet(manifest, getHollowBodyId(body));

export const useHasHollowModel = (body: BodyId): boolean => hasHollowModel(useManifest(), body);

/**
 * Whether the cavaquinho's own, smaller body exists. Three Pieces only published four; the
 * others borrow the guitar's, unless a shop brings its own.
 */
export const useHasMiniBody = (body: BodyId): boolean =>
  hasModelSet(useManifest(), getMiniBodyId(body));

export type ModelSlot = "base" | "body" | "headstock" | "whammy";

/** Model sets that make up the design. On some bodies the whammy sits in a different place. */
export function getModelSetIds(
  { size, body, headstock, whammy, fill }: Design,
  manifest: Manifest,
): Record<ModelSlot, string | null> {
  const isCavaquinho = size === "cavaquinho";
  const toNeckVariant = (id: string) => (isCavaquinho ? toShortNeckId(id) : id);
  const neck = {
    base: toNeckVariant("base"),
    headstock: headstock && toNeckVariant(`headstock-${headstock}`),
  };
  const mini = getMiniBodyId(body);
  if (isCavaquinho && hasModelSet(manifest, mini))
    return { ...neck, body: fill === "hollow" ? `${mini}-hollow` : mini, whammy: null };

  const isHollow = fill === "hollow" && hasHollowModel(manifest, body);
  const plate = whammy ? "whammy" : "no-whammy";
  const bodyWhammy = `${plate}-${body}`;
  return {
    ...neck,
    body: isHollow ? getHollowBodyId(body) : `body-${body}`,
    whammy: isHollow ? null : hasModelSet(manifest, bodyWhammy) ? bodyWhammy : plate,
  };
}

const getModelFiles = (design: Design, manifest: Manifest): string[] =>
  Object.values(getModelSetIds(design, manifest)).flatMap(
    (id) => (id && manifest.modelSets[id]?.file) || [],
  );

/** Requests the guitar's models while the scene code is still loading. */
export async function preloadModels(design: Design): Promise<void> {
  const manifest = await loadManifest();
  await Promise.all(getModelFiles(design, manifest).map((file) => downloadModel(file)));
}

type PreloadScope = "none" | "neighbors" | "all";

/** How much to preload without burning the data of people on mobile or metered connections. */
function getPreloadScope(): PreloadScope {
  const network = (
    navigator as { connection?: { saveData?: boolean; effectiveType?: string; type?: string } }
  ).connection;
  if (network?.saveData || (network?.effectiveType ?? "4g") !== "4g") return "none";
  // The iPhone does not reveal its network type: a touch screen counts as mobile data.
  return network?.type === "cellular" || matchMedia("(hover: none)").matches ? "neighbors" : "all";
}

/**
 * What is still missing to switch bodies and headstocks without waiting, one file at a time. On mobile, only the
 * bodies next to the current one, and only for people who have already switched once. `isLoaded`:
 * what the scene has already parsed.
 */
export async function preloadOtherModels(
  design: Design,
  manifest: Manifest,
  {
    hasSwitchedBody,
    isLoaded,
    stop,
  }: { hasSwitchedBody: boolean; isLoaded: (a: string) => boolean; stop: AbortSignal },
): Promise<void> {
  const scope = getPreloadScope();
  if (scope === "none" || (scope === "neighbors" && !hasSwitchedBody)) return;
  const currentIndex = BODIES.findIndex(({ id }) => id === design.body);
  const bodies = BODIES.filter((_, i) => scope === "all" || Math.abs(i - currentIndex) === 1);
  const headstocks = scope === "all" ? HEADSTOCKS : [];
  const others: Design[] = [
    ...bodies.map(({ id }) => ({ ...design, body: id })),
    ...headstocks.map(({ id }) => ({ ...design, headstock: id })),
  ];
  const files = others.flatMap((other) => getModelFiles(other, manifest));
  for (const file of new Set(files)) {
    if (stop.aborted) return;
    if (!isLoaded(file)) await downloadModel(file, "low");
  }
}
