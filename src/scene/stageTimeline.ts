import { lightsAt, type Timeline } from "./timeline";

/**
 * Stage light and smoke, driven by the same clock as the camera. No WebGL.
 *
 * Nothing here flashes: from blackout to the end of the sequence, every stage light only rises.
 * That keeps the scene well under the limit of three flashes per second, even with the five frets
 * lighting up within 0.7 s.
 */
export interface StageLight {
  /** How far the guitar has swapped studio light for stage light. Changes in the dark. */
  stageBlend: number;
  /** Smoke that is noticeable without any spotlight. */
  haze: number;
  /** Spotlights, in opening order. The first two are the backlight. */
  spotlights: number[];
  /** Rim light sweeping along the guitar: position (0 = foot, 1 = tip) and strength. */
  rimSweep: [position: number, strength: number];
  /** How many of the five frets are lit, from 0 to 1, in soft steps. */
  litFrets: number;
  /** How much the smoke has thinned around the guitar. */
  smokeClearing: number;
}

export const SPOTLIGHT_COUNT = 6;
const BACKLIGHT_COUNT = 2;
/** Between one spotlight and the next, in ms. */
const STEP = 95;
const OPENING_DURATION = 520;

export const STAGE_OFF: StageLight = {
  stageBlend: 0,
  haze: 0,
  spotlights: Array.from({ length: SPOTLIGHT_COUNT }, () => 0),
  rimSweep: [0, 0],
  litFrets: 0,
  smokeClearing: 0,
};
export const STAGE_LIT: StageLight = {
  stageBlend: 1,
  haze: 1,
  spotlights: Array.from({ length: SPOTLIGHT_COUNT }, () => 1),
  rimSweep: [1, 0],
  litFrets: 1,
  smokeClearing: 1,
};

const smoothstep = (t: number, from: number, to: number) => {
  const k = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return k * k * (3 - 2 * k);
};

export function stageLightAt(t: number, r: Timeline): StageLight {
  const { countdown, backlight, burst, pushIn } = r;
  const { rimPosition, strength } = lightsAt(t, r);
  const opening = smoothstep(t, burst, burst + pushIn * 0.6);
  return {
    stageBlend: smoothstep(t, r.blackout * 0.86, r.blackout),
    haze: 0.14 * smoothstep(t, r.blackout * 0.6, r.rimLight[1]) + 0.86 * opening,
    spotlights: STAGE_LIT.spotlights.map((_, i) => {
      if (i < BACKLIGHT_COUNT)
        return (
          0.42 * smoothstep(t, backlight + i * STEP, backlight + i * STEP + 460) +
          0.58 * smoothstep(t, burst, burst + OPENING_DURATION)
        );
      const turn = burst + (i - BACKLIGHT_COUNT) * STEP;
      return smoothstep(t, turn, turn + OPENING_DURATION);
    }),
    rimSweep: [rimPosition, strength],
    // Each rise lasts longer than the interval, so the steps blend together.
    litFrets: [0, 1, 2, 3, 4].reduce((sum, i) => {
      const turn = countdown.start + i * countdown.step;
      return sum + smoothstep(t, turn, turn + 260) / 5;
    }, 0),
    // Slightly ahead of the spotlights: smoke thins as they rise and nothing exceeds its final level.
    smokeClearing: smoothstep(t, burst - 160, burst + OPENING_DURATION),
  };
}

export function mixStageLight(a: StageLight, b: StageLight, k: number): StageLight {
  const m = (x: number, y: number) => x + (y - x) * k;
  return {
    stageBlend: m(a.stageBlend, b.stageBlend),
    haze: m(a.haze, b.haze),
    spotlights: a.spotlights.map((v, i) => m(v, b.spotlights[i]!)),
    rimSweep: [a.rimSweep[0], m(a.rimSweep[1], b.rimSweep[1])],
    litFrets: m(a.litFrets, b.litFrets),
    smokeClearing: m(a.smokeClearing, b.smokeClearing),
  };
}
