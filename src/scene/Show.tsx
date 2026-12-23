import { useFrame, useThree } from "@react-three/fiber";
import { useEffect } from "react";
import { setGuitarLights, setStageLight, stageUniforms } from "./environment";
import { getStageLight, isStageLightChanging } from "./liveStage";
import { now, registry } from "./registry";
import {
  SKIP_DURATION,
  FULL_LIGHTS,
  returnLightsAt,
  lightsAt,
  mixLights,
  RETURN_TIMELINE,
  type GuitarLights,
} from "./timeline";

/** Light at this moment; null when no show is running. */
function getCurrentLights(): GuitarLights | null {
  const { show, returning } = registry;
  const timestamp = now();
  if (show) {
    const skip = show.skip === null ? 0 : Math.max(0, timestamp - show.skip) / SKIP_DURATION;
    const t = (show.skip ?? timestamp) - show.start;
    if (skip >= 1 || t >= show.timeline.end) registry.show = null;
    else {
      const lights = lightsAt(t, show.timeline);
      if (t < show.timeline.blackout) {
        lights.mainLight *= show.initialLight;
        lights.lit = lights.lit.map((v) => v * show.initialLight);
      }
      return mixLights(lights, FULL_LIGHTS, skip * skip * (3 - 2 * skip));
    }
  }
  if (returning) {
    const t = timestamp - returning.start;
    if (t < RETURN_TIMELINE.end) return returnLightsAt(t, returning.initialLight);
    registry.returning = null;
  }
  return null;
}

/**
 * Turns the guitar's lights on and off following the timeline. `foot` and `tip`: Y of both ends, in
 * mm.
 */
export function Show({ foot, tip }: { foot: number; tip: number }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => () => setGuitarLights(null), []);
  useFrame(() => {
    const light = getStageLight(now());
    if (light.stageBlend > 0 || stageUniforms.uStage.value > 0) setStageLight(light, foot, tip);
    if (isStageLightChanging()) invalidate();
    if (!registry.show && !registry.returning) return;
    setGuitarLights(getCurrentLights(), foot, tip);
    invalidate();
  });
  return null;
}
