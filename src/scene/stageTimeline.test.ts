import { describe, expect, it } from "vitest";
import { TIMELINES } from "./timeline";
import { stageLightAt, mixStageLight, STAGE_LIT, STAGE_OFF } from "./stageTimeline";

const instants = Array.from({ length: 600 }, (_, i) => i * 10);

describe.each(Object.entries(TIMELINES))("stage light, %s timeline", (_, timeline) => {
  it("starts off and ends lit", () => {
    const initial = stageLightAt(0, timeline);
    expect(initial.spotlights.every((v) => v === 0)).toBe(true);
    expect(initial.haze).toBe(0);
    const end = stageLightAt(timeline.end, timeline);
    for (const v of [...end.spotlights, end.haze, end.litFrets]) expect(v).toBeCloseTo(1, 3);
    expect(end.smokeClearing).toBeGreaterThan(0.9);
  });

  it("never flashes: apart from the rim light, everything only rises", () => {
    let before = stageLightAt(0, timeline);
    for (const t of instants) {
      const { haze, spotlights, litFrets, smokeClearing } = stageLightAt(t, timeline);
      expect(haze).toBeGreaterThanOrEqual(before.haze - 1e-9);
      expect(litFrets).toBeGreaterThanOrEqual(before.litFrets - 1e-9);
      expect(smokeClearing).toBeGreaterThanOrEqual(before.smokeClearing - 1e-9);
      spotlights.forEach((v, i) => {
        expect(v).toBeGreaterThanOrEqual(before.spotlights[i]! - 1e-9);
        // Nor jumps: none opens in less than a sixth of a second.
        expect(v - before.spotlights[i]!).toBeLessThan(0.06);
      });
      before = stageLightAt(t, timeline);
    }
  });
});

it("the mix goes from one end to the other", () => {
  expect(mixStageLight(STAGE_OFF, STAGE_LIT, 0).spotlights).toEqual(STAGE_OFF.spotlights);
  expect(mixStageLight(STAGE_OFF, STAGE_LIT, 1).spotlights).toEqual(STAGE_LIT.spotlights);
});
