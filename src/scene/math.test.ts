import { describe, expect, it } from "vitest";
import { fitEngravedName } from "./nameFitting";
import {
  nearestAngle,
  computeFreeArea,
  framePoints,
  tiltPoint,
  findBestTilt,
  projectPoint,
  easeInOutCubic,
} from "./framing";
import type { Vector3Tuple } from "../models/manifest";

const GUITAR: Vector3Tuple[] = [];
for (const x of [-160, 160])
  for (const y of [-190, 180]) for (const z of [-45, 40]) GUITAR.push([x, y, z]);
for (const x of [-45, 45])
  for (const y of [180, 760]) for (const z of [-30, 10]) GUITAR.push([x, y, z]);

const FOV = (28 * Math.PI) / 180;
const ORBIT_ANGLES = [
  { azimuth: 0, elevation: 0 },
  { azimuth: Math.PI, elevation: 0.1 },
  { azimuth: 0.8, elevation: -0.5 },
];

describe("framePoints", () => {
  it.each([0.3, 0.46, 0.9, 1, 1.6, 3])("crops nothing at aspect ratio %d", (aspectRatio) => {
    const lens = { fov: FOV, aspectRatio };
    for (const angles of ORBIT_ANGLES) {
      const e = framePoints(GUITAR, angles, lens, 0.06);
      const projected = GUITAR.map((p) => projectPoint(p, e, angles, lens));
      const max = Math.max(...projected.flat().map(Math.abs));
      expect(max).toBeLessThanOrEqual(0.88 + 1e-9);
      // Touches the margin on at least one axis: no space is wasted.
      expect(max).toBeGreaterThan(0.879);
    }
  });

  it("does not break without points", () => {
    expect(framePoints([], ORBIT_ANGLES[0]!, { fov: FOV, aspectRatio: 1 }).distance).toBe(1);
  });
});

describe("findBestTilt", () => {
  it("stands upright on a narrow screen", () => {
    expect(findBestTilt(GUITAR, { fov: FOV, aspectRatio: 0.46 })).toBe(0);
  });

  it("leans right on a wide screen and brings the camera closer", () => {
    const lens = { fov: FOV, aspectRatio: 1.5 };
    const angle = findBestTilt(GUITAR, lens);
    expect(angle).toBeGreaterThan(0.5);
    expect(tiltPoint([0, 700, 0], angle)[0]).toBeGreaterThan(0);
    const tilted = GUITAR.map((p) => tiltPoint(p, angle));
    expect(framePoints(tilted, ORBIT_ANGLES[0]!, lens).distance).toBeLessThan(
      framePoints(GUITAR, ORBIT_ANGLES[0]!, lens).distance * 0.8,
    );
  });
});

describe("animation", () => {
  it("picks the shortest turn", () => {
    expect(nearestAngle(3 * Math.PI, Math.PI)).toBeCloseTo(3 * Math.PI);
    expect(nearestAngle(-3, Math.PI)).toBeCloseTo(-Math.PI);
  });

  it("starts at 0 and ends at 1", () => {
    expect([easeInOutCubic(0), easeInOutCubic(0.5), easeInOutCubic(1)]).toEqual([0, 0.5, 1]);
  });
});

describe("fitEngravedName", () => {
  /** Fake text at 0.6 em per letter. */
  const measure = (letterCount: number, ascent = 70, descent = 0) => ({
    size: 100,
    left: 0,
    right: letterCount * 60,
    ascent,
    descent,
  });

  it.each([1, 4, 8, 15])("fits the area with %d letters", (letterCount) => {
    const a = fitEngravedName(measure(letterCount, 95, 22), 200, 44);
    expect(letterCount * 0.6 * a.size).toBeLessThanOrEqual(200);
    expect(a.y + 0.95 * a.size).toBeLessThanOrEqual(22);
    expect(a.y - 0.22 * a.size).toBeGreaterThanOrEqual(-22);
  });

  it("limits short names by the neck width, not the length", () => {
    expect(fitEngravedName(measure(2), 200, 44).size).toBeLessThanOrEqual(44 * 0.85);
  });

  it("centers the text along the length", () => {
    const a = fitEngravedName(measure(6), 200, 44);
    expect(a.x + (6 * 0.6 * a.size) / 2).toBeCloseTo(0);
  });
});

describe("computeFreeArea", () => {
  const zero = { top: 0, right: 0, base: 0, left: 0 };

  it("is the whole screen without margins", () => {
    const { lens, offset } = computeFreeArea(1440, 900, FOV, zero);
    expect(lens.fov).toBeCloseTo(FOV);
    expect(lens.aspectRatio).toBeCloseTo(1.6);
    expect(offset).toEqual([0, 0]);
  });

  it("moves the center to the remaining area", () => {
    const { lens, offset } = computeFreeArea(1440, 900, FOV, { ...zero, right: 440, top: 100 });
    expect(offset).toEqual([-220, 50]);
    expect(lens.aspectRatio).toBeCloseTo(1000 / 800);
    expect(Math.tan(lens.fov / 2)).toBeCloseTo((Math.tan(FOV / 2) * 800) / 900);
  });

  it("still leaves an area when margins exceed the screen", () => {
    const { lens, offset } = computeFreeArea(390, 400, FOV, { ...zero, top: 300, base: 600 });
    expect(lens.aspectRatio).toBeCloseTo(390 / 80);
    expect(Math.abs(offset[1])).toBeLessThan(200);
  });
});
