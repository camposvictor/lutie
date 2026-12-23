import { describe, expect, it } from "vitest";
import { framePoints, tiltPoint, projectPoint, type Lens } from "./framing";
import { computeOrbitFit, NO_ORBIT_FIT } from "./orbitFit";
import type { Vector3Tuple } from "../models/manifest";

const lens: Lens = { fov: 0.3, aspectRatio: 2.3 };
const FRONT = { azimuth: -0.14, elevation: 0.1 };
const getBoxCorners = (x: number, y0: number, y1: number, z: number) =>
  [-x, x].flatMap((a) => [y0, y1].flatMap((b) => [-z, z].map((c): Vector3Tuple => [a, b, c])));
/** Body wide at the bottom and a thin neck, leaning to the right. */
const points = [...getBoxCorners(160, 0, 400, 25), ...getBoxCorners(30, 400, 950, 15)].map((p) =>
  tiltPoint(p, 1.2),
);
const fullView = framePoints(points, FRONT, lens);
const fitAt = (azimuth: number, elevation = 0.1, closeness = 1) =>
  computeOrbitFit(
    points,
    fullView,
    { azimuth, elevation, distance: fullView.distance * closeness },
    lens,
  );

describe("computeOrbitFit", () => {
  it("leaves the front view and zoomed-in views alone", () => {
    expect(fitAt(FRONT.azimuth)).toEqual(NO_ORBIT_FIT);
    expect(fitAt(-0.9, 0.5, 0.6)).toEqual(NO_ORBIT_FIT);
  });

  it("keeps the guitar clear of the interface at any orbit angle", () => {
    for (let a = -Math.PI; a < Math.PI; a += 0.2)
      for (const elevation of [-0.6, 0, 0.6]) {
        const { zoom, lift } = fitAt(a, elevation);
        const ys = points.map(
          (p) => projectPoint(p, fullView, { azimuth: a, elevation }, lens)[1] * zoom + lift,
        );
        expect(Math.min(...ys)).toBeGreaterThanOrEqual(-0.981);
        expect(Math.max(...ys)).toBeLessThanOrEqual(1.151);
        expect(zoom).toBeLessThanOrEqual(1);
      }
  });

  it("changes gradually with the angle", () => {
    for (let a = -1.5; a < 1.5; a += 0.02)
      expect(Math.abs(fitAt(a + 0.02).zoom - fitAt(a).zoom)).toBeLessThan(0.03);
  });
});
