import { describe, expect, it } from "vitest";
import {
  cameraOffsetAt,
  returnLightsAt,
  lightsAt,
  returnStageAt,
  skipStageAt,
  stageAt,
  TIMELINES,
  smoothTrack,
  RETURN_TIMELINE,
} from "./timeline";

describe.each(Object.entries(TIMELINES))("%s timeline", (_, r) => {
  const times = Array.from(
    { length: Math.floor((r.end - r.blackout) / 16) },
    (_, i) => r.blackout + i * 16,
  );

  it("starts and ends in the usual light", () => {
    expect(lightsAt(0, r).mainLight).toBe(1);
    const end = lightsAt(r.end, r);
    expect(end.mainLight).toBeCloseTo(1, 1);
    expect(end.trail).toBe(0);
    expect(end.glow.every((b) => b === 0)).toBe(true);
    expect(end.lit).toEqual([1, 1, 1, 1, 1, 1]);
  });

  it("is dark before the burst", () => {
    expect(lightsAt(r.blackout, r).mainLight).toBe(0);
    expect(lightsAt(r.burst, r).mainLight).toBe(0);
  });

  it("the camera ends at the final view, with no jump along the way", () => {
    const end = cameraOffsetAt(r.end, r);
    expect(Math.abs(end.azimuth)).toBeLessThan(0.004);
    expect(end.scale).toBeCloseTo(1, 2);
    expect(end.follow).toBeCloseTo(0, 6);
    expect(end.placement).toBeCloseTo(1, 6);
    for (const t of times) {
      const [a, b] = [cameraOffsetAt(t, r), cameraOffsetAt(t + 16, r)];
      expect(Math.abs(b.azimuth - a.azimuth)).toBeLessThan(0.03);
      expect(Math.abs(b.scale - a.scale)).toBeLessThan(0.02);
    }
  });
});

it("the frets light up one at a time, from the tip to the body", () => {
  const r = TIMELINES.full;
  const litTimes = [0, 1, 2, 3, 4].map((i) => {
    let t = r.blackout;
    while (lightsAt(t, r).lit[i]! < 0.5) t += 5;
    return t;
  });
  for (let i = 1; i < 5; i++)
    expect(litTimes[i]! - litTimes[i - 1]!).toBeCloseTo(r.countdown.step, -1);
  expect(litTimes[4]!).toBeLessThan(r.backlight);
});

it.each(Object.entries(TIMELINES))("%s: no camera jerk after the blackout", (_, r) => {
  // Acceleration per s², measured frame by frame; the camera cut happens in the dark.
  const h = 1 / 60;
  for (const channel of ["scale", "azimuth", "elevation", "follow", "placement"] as const) {
    const valueAt = (t: number) => cameraOffsetAt(t, r)[channel];
    let before: number | null = null;
    for (let t = r.blackout + 20; t < r.end + 200; t += 1000 * h) {
      const a = (valueAt(t + 1000 * h) - 2 * valueAt(t) + valueAt(t - 1000 * h)) / (h * h);
      expect(Math.abs(a)).toBeLessThan(2.2);
      if (before !== null) expect(Math.abs(a - before)).toBeLessThan(0.25);
      before = a;
    }
  }
});

it.each(Object.entries(TIMELINES))("%s: the summary rises with the guitar almost still", (_, r) => {
  const stage = stageAt(r.summary, r, false);
  expect(stage.paper).toBe(0);
  expect(stage.line(0)).toBe(0);
  expect(Math.abs(cameraOffsetAt(r.summary, r).scale - 1)).toBeLessThan(0.02);
  const end = stageAt(r.summary + r.paper + 700, r, true);
  expect(end).toMatchObject({ backdrop: 1, paper: 1, engravedName: 1, skip: 0 });
  expect(end.darkness).toBeCloseTo(0.3);
  expect(end.line(12)).toBeCloseTo(1, 6);
});

it("skip and return start from what is on screen", () => {
  const from = stageAt(2900, TIMELINES.full, true);
  for (const p of [skipStageAt(0, from, true), returnStageAt(0, from)]) {
    expect(p.darkness).toBeCloseTo(from.darkness);
    expect(p.engravedName).toBeCloseTo(from.engravedName);
    expect(p.paper).toBeCloseTo(from.paper);
  }
  expect(returnStageAt(RETURN_TIMELINE.end, from)).toMatchObject({ engravedName: 0, paper: 0 });
  expect(returnStageAt(RETURN_TIMELINE.end, from).darkness).toBeCloseTo(0);
  expect(returnLightsAt(0, 0.4).mainLight).toBeCloseTo(0.4);
  expect(returnLightsAt(RETURN_TIMELINE.end, 0.4).mainLight).toBe(1);
});

it("the track rounds the corners and never overshoots them", () => {
  const corners = [
    [100, 0, 50],
    [200, 1, 50],
    [400, -1, 80],
  ] as const;
  expect(smoothTrack(50, corners)).toBe(0);
  expect(smoothTrack(480, corners)).toBeCloseTo(-1);
  for (let t = 0; t <= 600; t += 5) {
    expect(smoothTrack(t, corners)).toBeLessThanOrEqual(1);
    expect(smoothTrack(t, corners)).toBeGreaterThanOrEqual(-1.000001);
  }
});
