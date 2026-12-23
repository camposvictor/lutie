import { useCallback, useEffect, useRef, useState } from "react";
import type { Design } from "../design/types";
import { loadModelSet, isModelParsed, type ModelSet } from "./loader";
import {
  preloadOtherModels,
  loadManifest,
  getModelSetIds,
  useManifest,
  type ModelSlot,
} from "../models/availability";
import type { Manifest } from "../models/manifest";

export interface LoadFailure {
  /** "manifest" or the model set id, such as "body-stratocaster". */
  modelSet: string;
  error: Error;
  retry: () => void;
}

export type Assembly = Record<ModelSlot, ModelSet | null>;

const EMPTY_ASSEMBLY: Assembly = { base: null, body: null, headstock: null, whammy: null };

/** After the guitar appears, so it doesn't compete with the first frames and touches. */
const PRELOAD_DELAY_MS = 1500;

/**
 * Model sets that make up the guitar. They swap as a block: the previous guitar stays whole on
 * screen until every part of the new one arrives, so one body's whammy never shows up on another.
 */
export function useModelSets(
  design: Design,
  onFailure?: (failure: LoadFailure) => void,
): { assembly: Assembly; manifest: Manifest | null; isComplete: boolean } {
  const manifest = useManifest();
  const [assembly, setAssembly] = useState(EMPTY_ASSEMBLY);
  const [attempt, setAttempt] = useState(0);

  const notify = useRef(onFailure);
  useEffect(() => {
    notify.current = onFailure;
  }, [onFailure]);

  const reportFailure = useCallback((modelSet: string, error: unknown) => {
    notify.current?.({
      modelSet,
      error: error instanceof Error ? error : new Error(String(error)),
      retry: () => setAttempt((n) => n + 1),
    });
  }, []);

  useEffect(() => {
    let latest = true;
    loadManifest().catch((error: unknown) => latest && reportFailure("manifest", error));
    return () => {
      latest = false;
    };
  }, [attempt, reportFailure]);

  const requestedSets = manifest && getModelSetIds(design, manifest);
  const { base, body, headstock, whammy } = requestedSets ?? {};
  useEffect(() => {
    if (!base || !body || headstock === undefined || whammy === undefined) return;
    let latest = true;
    const load = (id: string | null) =>
      id === null
        ? null
        : loadModelSet(id).catch((error: unknown) => {
            if (latest) reportFailure(id, error);
            return undefined;
          });
    void Promise.all([base, body, headstock, whammy].map(load)).then((newSets) => {
      if (latest) setAssembly((before) => mergeAssembly(before, newSets));
    });
    return () => {
      latest = false;
    };
  }, [base, body, headstock, whammy, attempt, reportFailure]);

  // Without a headstock or whammy there is still a guitar to show; base and body are essential.
  const isComplete = Boolean(assembly.base && assembly.body);

  const latest = useRef(design);
  useEffect(() => {
    latest.current = design;
  }, [design]);
  // With the guitar on screen and the network idle, preload the other bodies.
  const { body: designBody, whammy: designWhammy, fill } = design;
  const [initialBody] = useState(designBody);
  const hasSwitchedBody = useRef(false);
  useEffect(() => {
    if (designBody !== initialBody) hasSwitchedBody.current = true;
    if (!isComplete || !manifest) return;
    const stop = new AbortController();
    const id = setTimeout(() => {
      // On failure, the actual switch downloads it on demand, and only then reports.
      preloadOtherModels(latest.current, manifest, {
        hasSwitchedBody: hasSwitchedBody.current,
        isLoaded: isModelParsed,
        stop: stop.signal,
      }).catch(() => {});
    }, PRELOAD_DELAY_MS);
    return () => {
      clearTimeout(id);
      stop.abort();
    };
  }, [isComplete, manifest, initialBody, designBody, designWhammy, fill]);

  return { assembly, manifest, isComplete };
}

/** `undefined` = failed to load: keep what was there, if it still matches the rest. */
export function mergeAssembly<T>(
  before: Record<ModelSlot, T | null>,
  [base, body, headstock, whammy]: readonly (T | null | undefined)[],
): Record<ModelSlot, T | null> {
  const assembly = {
    base: base ?? before.base,
    body: body ?? before.body,
    // The previous headstock only fits the same neck.
    headstock:
      headstock !== undefined
        ? headstock
        : (base ?? before.base) === before.base
          ? before.headstock
          : null,
  };
  // The whammy plate is cut for the body: the old one only works if the body also stayed.
  const bodyWhammy = body === undefined ? undefined : whammy;
  const previousWhammy = assembly.body === before.body ? before.whammy : null;
  return { ...assembly, whammy: bodyWhammy === undefined ? previousWhammy : bodyWhammy };
}
