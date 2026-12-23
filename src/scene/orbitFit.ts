import { getCameraBasis, type OrbitAngles, type Framing, type Lens } from "./framing";
import type { Vector3Tuple } from "../models/manifest";

/** How much to shrink and raise the image so the orbited guitar doesn't go behind the interface. */
export interface OrbitFit {
  /** Scales the image: 1 = unchanged. */
  zoom: number;
  /** Upwards, in halves of the free height. */
  lift: number;
}
export const NO_ORBIT_FIT: OrbitFit = { zoom: 1, lift: 0 };

/** Guitar's reach limits, in halves of the free area. The toolbar has gaps between its buttons. */
const LIMITS = { side: 1, down: 0.98, up: 1.15 };
/** Closer than this to the full-guitar view means the user zoomed in: that choice is theirs. */
const NEAR_RANGE: [number, number] = [0.7, 0.95];

const dot = (a: Vector3Tuple, b: Vector3Tuple) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Depends only on the angle and on how far the user zoomed in, so dragging the guitar sideways
 * still works. In `fullView`, the front view, it adjusts nothing.
 */
export function computeOrbitFit(
  points: readonly Vector3Tuple[],
  fullView: Framing,
  { azimuth, elevation, distance }: OrbitAngles & { distance: number },
  lens: Lens,
): OrbitFit {
  const k = Math.min(
    1,
    Math.max(0, (distance / fullView.distance - NEAR_RANGE[0]) / (NEAR_RANGE[1] - NEAR_RANGE[0])),
  );
  const weight = k * k * (3 - 2 * k);
  if (weight === 0 || points.length === 0) return NO_ORBIT_FIT;
  const { right, up, back } = getCameraBasis({ azimuth, elevation });
  const [cx, cy, cz] = [right, up, back].map((axis) => dot(fullView.target, axis)) as Vector3Tuple;
  const farthest = Math.max(distance, fullView.distance);
  const ty = Math.tan(lens.fov / 2);
  const tx = ty * lens.aspectRatio;
  let [side, top, base] = [0, -Infinity, Infinity];
  for (const p of points) {
    const z = farthest - (dot(p, back) - cz);
    const y = (dot(p, up) - cy) / (z * ty);
    side = Math.max(side, Math.abs(dot(p, right) - cx) / (z * tx));
    top = Math.max(top, y);
    base = Math.min(base, y);
  }
  const zoom = Math.min(1, LIMITS.side / side, (LIMITS.up + LIMITS.down) / (top - base));
  const shortfall = Math.max(0, -LIMITS.down - base * zoom);
  const excess = Math.max(0, top * zoom - LIMITS.up);
  return { zoom: 1 + (zoom - 1) * weight, lift: (shortfall - excess) * weight };
}
