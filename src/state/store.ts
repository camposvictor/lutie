import { create } from "zustand";
import { encodeDesign } from "../design/shareLink";
import { normalizeDesign } from "../design/normalize";
import { INITIAL_DESIGN } from "../design/defaults";
import { isFullCustomization } from "./customization";
import {
  changeRoleColor,
  paintRole,
  paintGroup,
  resetParts,
  randomizeColors,
} from "../design/rules";
import type { Design, DesignState, PartGroup } from "../design/types";

export const HISTORY_LIMIT = 100;
/** Pause that ends a step of typing. */
export const GROUPING_PAUSE_MS = 1000;

const isSameDesign = (a: Design, b: Design): boolean => encodeDesign(a) === encodeDesign(b);

/** Only typing is grouped: every other change is a step. */
function getChangeKey(patch: Partial<Design>): string | null {
  const keys = Object.keys(patch) as (keyof Design)[];
  return keys.length === 1 && keys[0] === "engravedName" ? "engravedName" : null;
}

function getValidFocus(focus: PartGroup | null, before: Design, after: Design): PartGroup | null {
  if (before.body !== after.body) return null;
  if (focus === "headstockFront" && after.headstock === null) return null;
  if (focus === "bodyFront" && after.fill === "hollow") return null;
  if (focus === "whammyBezel" && !after.whammy) return null;
  return focus;
}

export function createUseDesign(initialDesign: Design, isFull = isFullCustomization) {
  let past: Design[] = [];
  let future: Design[] = [];
  let lastChange: { key: string; time: number } | null = null;

  return create<DesignState>()((set, get) => {
    const publish = (design: Design) =>
      set((state) => ({
        design,
        focus: getValidFocus(state.focus, state.design, design),
        canUndo: past.length > 0,
        canRedo: future.length > 0,
      }));

    const record = (next: Design, key: string | null = null) => {
      const current = get().design;
      const design = normalizeDesign(next);
      if (isSameDesign(current, design)) return;

      const now = Date.now();
      const isContinuation =
        key !== null && lastChange?.key === key && now - lastChange.time < GROUPING_PAUSE_MS;
      if (!isContinuation) past = [...past, current].slice(-HISTORY_LIMIT);
      lastChange = key === null ? null : { key, time: now };
      future = [];

      // Typing and deleting everything in the same step must not leave an undo with no effect.
      const previous = past.at(-1);
      if (isContinuation && previous && isSameDesign(previous, design)) {
        past = past.slice(0, -1);
        lastChange = null;
      }
      publish(design);
    };

    return {
      design: normalizeDesign(initialDesign),
      focus: null,
      canUndo: false,
      canRedo: false,
      update: (patch) => {
        const definedChanges = Object.fromEntries(
          Object.entries(patch).filter(([, value]) => value !== undefined),
        ) as Partial<Design>;
        record({ ...get().design, ...definedChanges }, getChangeKey(definedChanges));
      },
      paint: (group, color) => record(paintGroup(get().design, group, color)),
      paintRole: (colorRole, color) =>
        record((isFull() ? paintRole : changeRoleColor)(get().design, colorRole, color)),
      resetParts: (colorRole) => record(resetParts(get().design, colorRole)),
      replace: (design) => record(design),
      randomize: () => record(randomizeColors(get().design, isFull())),
      undo: () => {
        const previous = past.at(-1);
        if (!previous) return;
        past = past.slice(0, -1);
        future = [...future, get().design];
        lastChange = null;
        publish(previous);
      },
      redo: () => {
        const nextDesign = future.at(-1);
        if (!nextDesign) return;
        future = future.slice(0, -1);
        past = [...past, get().design];
        lastChange = null;
        publish(nextDesign);
      },
      setFocus: (focus) => set({ focus }),
    };
  });
}

/** The guitar on screen. `startDesign` opens the link's or the saved one. */
export const useDesign = createUseDesign(INITIAL_DESIGN);
