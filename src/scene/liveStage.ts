import { registry } from "./registry";
import { SKIP_DURATION, RETURN_TIMELINE } from "./timeline";
import {
  stageLightAt,
  mixStageLight,
  STAGE_LIT,
  STAGE_OFF,
  type StageLight,
} from "./stageTimeline";

/** Where the page is, from the stage's point of view. */
export type StageMoment = "outside" | "entering" | "lit" | "leaving";

const smoothstep = (k: number) => {
  const t = Math.min(1, Math.max(0, k));
  return t * t * (3 - 2 * t);
};

let isStageEnabled = false;
let moment: StageMoment = "outside";
let light: StageLight = STAGE_OFF;
/** Frame time at which `light` was computed. */
let computedAt = 0;
/** Where the current shortcut (skip or return) starts from. */
let departure: { timestamp: number; from: StageLight } | null = null;

const slideTo = (timestamp: number, start: number, duration: number, end: StageLight) => {
  if (departure?.timestamp !== start) departure = { timestamp: start, from: light };
  return mixStageLight(departure.from, end, smoothstep((timestamp - start) / duration));
};

function computeStageLight(timestamp: number, step: number): StageLight {
  const { show, returning } = registry;
  if (returning) return slideTo(timestamp, returning.start, RETURN_TIMELINE.swap - 40, STAGE_OFF);
  if (show?.skip != null) return slideTo(timestamp, show.skip, SKIP_DURATION, STAGE_LIT);
  if (show) return stageLightAt(timestamp - show.start, show.timeline);
  if (moment === "lit") return mixStageLight(light, STAGE_LIT, 1 - Math.exp(-3 * step));
  // The scene gets the request a moment after the page does: until then, the light stays as it is.
  return moment === "outside" ? STAGE_OFF : light;
}

/**
 * Stage light for the current frame. Both the smoke and the guitar ask here: the first to ask
 * computes it and the other gets the same value. A beam and its light on the plastic rise together.
 */
export function getStageLight(timestamp: number): StageLight {
  if (!isStageEnabled) return STAGE_OFF;
  if (timestamp !== computedAt) {
    light = computeStageLight(timestamp, Math.min(Math.max(timestamp - computedAt, 0), 50) / 1000);
    computedAt = timestamp;
  }
  return light;
}

/** The light will keep changing on its own over the next frames. */
export const isStageLightChanging = (): boolean =>
  registry.show !== null ||
  registry.returning !== null ||
  (moment === "lit" && 1 - Math.min(light.smokeClearing, ...light.spotlights) > 0.002);

/** `immediate`: no transition, for people who asked for reduced motion. */
export function setStageMoment(next: StageMoment, immediate: boolean): void {
  moment = next;
  if (immediate || next === "outside") {
    const end = next === "lit" ? STAGE_LIT : STAGE_OFF;
    // On return, the light is still dimming when the editor mounts.
    if (immediate || !registry.returning) light = end;
  }
  registry.state?.invalidate();
}

/** Without the smoke stage, the guitar keeps the studio light. */
export function setStageEnabled(enabled: boolean): void {
  isStageEnabled = enabled;
  light = STAGE_OFF;
  registry.state?.invalidate();
}
