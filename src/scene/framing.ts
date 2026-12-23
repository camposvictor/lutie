import type { Vector3Tuple } from "../models/manifest";

/** Pure camera math: no three, no DOM, so it can be tested on its own. */

export interface OrbitAngles {
  /** Orbit around the screen's vertical axis, in radians. 0 = front; π = back. */
  azimuth: number;
  /** Elevation in radians. Positive = camera above the guitar. */
  elevation: number;
}

export interface Lens {
  /** Vertical field of view, in radians. */
  fov: number;
  aspectRatio: number;
}

export interface Framing {
  target: Vector3Tuple;
  distance: number;
}

const dot = (a: Vector3Tuple, b: Vector3Tuple) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Orthonormal camera basis: right, up and the direction from target to camera. */
export function getCameraBasis({ azimuth, elevation }: OrbitAngles): {
  right: Vector3Tuple;
  up: Vector3Tuple;
  back: Vector3Tuple;
} {
  const [sa, ca, se, ce] = [
    Math.sin(azimuth),
    Math.cos(azimuth),
    Math.sin(elevation),
    Math.cos(elevation),
  ];
  return {
    right: [ca, 0, -sa],
    up: [-sa * se, ce, -ca * se],
    back: [sa * ce, se, ca * ce],
  };
}

/** Rotates around Z. Positive leans the top end to the viewer's right. */
export function tiltPoint([x, y, z]: Vector3Tuple, angle: number): Vector3Tuple {
  const [s, c] = [Math.sin(angle), Math.cos(angle)];
  return [x * c + y * s, y * c - x * s, z];
}

/**
 * Shortest distance at which every point fits on screen, with the target centered.
 *
 * On each screen axis, a point (x, z) fits when |x - target| <= (distance - z) * tangent.
 * The largest clearance required on each side gives distance and center at once, without iterating.
 */
export function framePoints(
  points: readonly Vector3Tuple[],
  angles: OrbitAngles,
  lens: Lens,
  margin = 0.06,
): Framing {
  if (points.length === 0) return { target: [0, 0, 0], distance: 1 };
  const { right, up, back } = getCameraBasis(angles);
  const ty = Math.tan(lens.fov / 2) * (1 - 2 * margin);
  const tx = ty * lens.aspectRatio;

  let [xPlus, xMinus, yPlus, yMinus] = [-Infinity, -Infinity, -Infinity, -Infinity];
  let [zMin, zMax] = [Infinity, -Infinity];
  for (const p of points) {
    const [x, y, z] = [dot(p, right), dot(p, up), dot(p, back)];
    xPlus = Math.max(xPlus, z + x / tx);
    xMinus = Math.max(xMinus, z - x / tx);
    yPlus = Math.max(yPlus, z + y / ty);
    yMinus = Math.max(yMinus, z - y / ty);
    zMin = Math.min(zMin, z);
    zMax = Math.max(zMax, z);
  }

  const cx = ((xPlus - xMinus) / 2) * tx;
  const cy = ((yPlus - yMinus) / 2) * ty;
  // The target sits at mid-depth so the orbit turns around the part itself.
  const cz = (zMin + zMax) / 2;
  const camera = Math.max((xPlus + xMinus) / 2, (yPlus + yMinus) / 2);

  const target = [0, 1, 2].map((i) => right[i]! * cx + up[i]! * cy + back[i]! * cz) as Vector3Tuple;
  return { target, distance: camera - cz };
}

export interface Margin {
  top: number;
  right: number;
  base: number;
  left: number;
}

/** Minimum area, in px, however large the requested margins are. */
const MIN_AREA = 80;

/**
 * The part of the screen the interface leaves uncovered. The lens is that of a screen made of just
 * that part; the offset is the distance, in px, from the full screen's center to the free area's
 * (positive = right and down).
 */
export function computeFreeArea(
  width: number,
  height: number,
  fov: number,
  { top, right, base, left }: Margin,
): { lens: Lens; offset: [number, number] } {
  const getFreeSpan = (total: number, before: number, after: number) => {
    const sum = before + after;
    // Margins that don't fit shrink together, in proportion.
    const maxMargins = Math.max(total - MIN_AREA, 0);
    const scale = sum > maxMargins ? maxMargins / sum : 1;
    return { size: total - sum * scale, offset: ((before - after) * scale) / 2 };
  };
  const x = getFreeSpan(width, left, right);
  const y = getFreeSpan(height, top, base);
  return {
    lens: {
      fov: 2 * Math.atan((Math.tan(fov / 2) * y.size) / height),
      aspectRatio: x.size / y.size,
    },
    offset: [x.offset, y.offset],
  };
}

/** Projects to normalized screen coordinates: within [-1, 1] is visible. */
export function projectPoint(
  p: Vector3Tuple,
  { target, distance }: Framing,
  angles: OrbitAngles,
  lens: Lens,
): [number, number] {
  const { right, up, back } = getCameraBasis(angles);
  const d: Vector3Tuple = [p[0] - target[0], p[1] - target[1], p[2] - target[2]];
  const t = Math.tan(lens.fov / 2);
  const z = distance - dot(d, back);
  return [dot(d, right) / (z * t * lens.aspectRatio), dot(d, up) / (z * t)];
}

const MAX_TILT = (75 * Math.PI) / 180;
/** How much size we accept losing to keep the diagonal pose. */
const ACCEPTED_LOSS = 0.06;

/**
 * Guitar tilt in the screen plane. On a narrow screen it stands upright; on a wide one it leans to
 * the right. Among angles nearly as good as the best, the least tilted wins.
 */
export function findBestTilt(points: readonly Vector3Tuple[], lens: Lens, margin = 0.06): number {
  if (lens.aspectRatio <= 0.8) return 0;
  const steps = 30;
  const options = Array.from({ length: steps + 1 }, (_, i) => {
    const angle = (MAX_TILT * i) / steps;
    const tiltedPoints = points.map((p) => tiltPoint(p, angle));
    const { distance } = framePoints(tiltedPoints, { azimuth: 0, elevation: 0 }, lens, margin);
    return { angle, distance };
  });
  const shortestDistance = Math.min(...options.map((o) => o.distance));
  return options.find((o) => o.distance <= shortestDistance * (1 + ACCEPTED_LOSS))!.angle;
}

/** Moves the destination angle to the turn nearest the origin, avoiding the long way around. */
export function nearestAngle(origin: number, destination: number): number {
  const fullTurn = 2 * Math.PI;
  return destination + Math.round((origin - destination) / fullTurn) * fullTurn;
}

export const easeInOutCubic = (t: number): number =>
  t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Elevation limit: near the pole the guitar collapses to a line and orbiting gets confusing. */
export const MAX_ELEVATION = (80 * Math.PI) / 180;
export const clampElevation = (e: number): number => clamp(e, -MAX_ELEVATION, MAX_ELEVATION);

export const clampDistance = (d: number, fullDistance: number, minDistance: number): number =>
  clamp(d, minDistance, fullDistance * 1.6);
