import { OrbitControls } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useMemo, useRef, type ComponentRef } from "react";
import { MathUtils, Vector3, type PerspectiveCamera } from "three";
import type { PartGroup } from "../design/types";
import { environmentUniforms } from "./environment";
import { OUTLINE_LAYER } from "./Outline";
import {
  MAX_ELEVATION,
  nearestAngle,
  getCameraBasis,
  framePoints,
  clampDistance,
  clampElevation,
  easeInOutCubic,
  type OrbitAngles,
  type Lens,
} from "./framing";
import { computeOrbitFit, NO_ORBIT_FIT } from "./orbitFit";
import { HALO_LAYER } from "./Halos";
import type { Vector3Tuple } from "../models/manifest";
import { now, registry } from "./registry";
import { cameraOffsetAt, type Timeline } from "./timeline";

interface Pose extends OrbitAngles {
  target: Vector3Tuple;
  distance: number;
}

/** Where the camera returns to when the screen changes size. "custom" = the person moved it. */
type ViewMode = "front" | "back" | "focus" | "custom";

const FRONT: OrbitAngles = { azimuth: -0.14, elevation: 0.1 };
const BACK: OrbitAngles = { azimuth: Math.PI - 0.14, elevation: 0.1 };
const MIN_DISTANCE = 130;
const FOCUS_DURATION = 500;
const BUTTON_DURATION = 220;
/**
 * Padding around the guitar in the studio image, in mm: the shadow, which falls to one side, fits
 * in it.
 */
const IMAGE_PADDING = 90;

/** Best view of each group. The others use the default detail view. */
const VIEWS: Partial<Record<PartGroup, OrbitAngles & { margin?: number }>> = {
  bodyFront: { azimuth: -0.2, elevation: 0.15, margin: 0.08 },
  bodyOutline: { azimuth: -0.75, elevation: 0.45, margin: 0.08 },
  neckFront: { azimuth: -0.2, elevation: 0.15, margin: 0.08 },
  neckBack: { azimuth: Math.PI - 0.3, elevation: 0.2, margin: 0.08 },
  engravedName: { azimuth: 0, elevation: 0.12, margin: 0.12 },
};
const DETAIL_VIEW = { azimuth: -0.3, elevation: 0.3, margin: 0.2 };

/** Desktop only: on phones the guitar turns upright and does not touch the options. */
const ORBIT_FIT_MIN_WIDTH = 961;

const prefersReducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const lerp = MathUtils.lerp;

interface Props {
  /** Lens and center of the area the interface does not cover. */
  lens: Lens;
  offset: [number, number];
  points: Vector3Tuple[];
  /** Foot of the body and tip of the neck, for the finale camera to travel between. */
  axis: [Vector3Tuple, Vector3Tuple];
  focusPoints: Vector3Tuple[] | null;
  focus: PartGroup | null;
  /** Changes with the body or the headstock: the camera goes back to the whole guitar. */
  silhouette: string;
  /** Changes on every click on a part, to reframe even when the focus is the same. */
  request: number;
}

export function Camera({
  lens,
  offset,
  points,
  axis,
  focusPoints,
  focus,
  silhouette,
  request,
}: Props) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const animation = useRef<{ from: Pose; to: Pose; start: number; duration: number } | null>(null);
  const mode = useRef<ViewMode>("front");
  const isFirstRun = useRef(true);
  const adaptiveResolution = useAdaptiveResolution();

  const fullView = useMemo(() => framePoints(points, FRONT, lens), [points, lens]);
  const fullDistance = fullView.distance;

  const placeCamera = useCallback(
    ({ target, distance, azimuth, elevation }: Pose) => {
      const { back } = getCameraBasis({ azimuth, elevation });
      camera.position
        .set(...back)
        .multiplyScalar(distance)
        .add(new Vector3(...target));
      const c = controls.current;
      if (!c) return;
      c.target.set(...target);
      c.update();
    },
    [camera],
  );

  const getCurrentPose = useCallback((): Pose => {
    const target = controls.current?.target ?? new Vector3();
    const d = camera.position.clone().sub(target);
    const distance = Math.max(d.length(), 1);
    return {
      target: target.toArray(),
      distance,
      azimuth: Math.atan2(d.x, d.z),
      elevation: Math.asin(MathUtils.clamp(d.y / distance, -1, 1)),
    };
  }, [camera]);

  const goTo = useCallback(
    (to: Pose, duration: number) => {
      const from = getCurrentPose();
      to = { ...to, azimuth: nearestAngle(from.azimuth, to.azimuth) };
      if (duration === 0 || prefersReducedMotion()) {
        animation.current = null;
        placeCamera(to);
      } else {
        animation.current = { from, to, start: -1, duration };
      }
      invalidate();
    },
    [getCurrentPose, placeCamera, invalidate],
  );

  const frameMode = useCallback(
    (duration: number) => {
      if (mode.current === "focus" && focus && focusPoints?.length) {
        const view = { ...DETAIL_VIEW, ...VIEWS[focus] };
        const e = framePoints(focusPoints, view, lens, view.margin);
        goTo({ ...view, ...e, distance: Math.max(e.distance, MIN_DISTANCE * 1.3) }, duration);
        return;
      }
      const angles = mode.current === "back" ? BACK : FRONT;
      goTo({ ...angles, ...framePoints(points, angles, lens) }, duration);
    },
    [focus, focusPoints, points, lens, goTo],
  );
  const frameModeRef = useRef(frameMode);
  useEffect(() => {
    frameModeRef.current = frameMode;
  }, [frameMode]);

  // The screen changed: redo the view, unless the person chose it with a gesture. When it is the
  // interface opening or closing, glide there; if the guitar's tilt changed too, there is nothing
  // to connect the two views.
  const lastScreen = useRef({ size, points });
  const currentOffset = useRef<[number, number]>([0, 0]);
  /**
   * How far the turned guitar is pushed back, already in px. It lives in the lens: the distance is
   * the one the person set.
   */
  const orbitState = useRef({ zoom: 1, lift: 0 });
  const applyOffset = useCallback(
    ([x, y]: [number, number]) => {
      currentOffset.current = [x, y];
      const { width, height } = size;
      const { zoom, lift } = orbitState.current;
      camera.zoom = zoom;
      y -= lift;
      if (x === 0 && y === 0) camera.clearViewOffset();
      else camera.setViewOffset(width, height, -x, -y, width, height);
    },
    [camera, size],
  );
  useEffect(() => {
    const isSame = lastScreen.current.size === size && lastScreen.current.points === points;
    const isSmooth = isSame && !isFirstRun.current && !prefersReducedMotion();
    lastScreen.current = { size, points };
    if (!isSmooth) applyOffset(offset);
    if (mode.current !== "custom") frameModeRef.current(isSmooth ? FOCUS_DURATION : 0);
    invalidate();
    // The points also change with the body, which has its own effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lens, offset, applyOffset]);

  const zoomBy = useCallback(
    (factor: number) => {
      const p = animation.current?.to ?? getCurrentPose();
      mode.current = "custom";
      const distance = clampDistance(p.distance / factor, fullDistance, MIN_DISTANCE);
      goTo({ ...p, distance }, BUTTON_DURATION);
    },
    [getCurrentPose, goTo, fullDistance],
  );
  const zoomByRef = useRef(zoomBy);
  useEffect(() => {
    zoomByRef.current = zoomBy;
  }, [zoomBy]);

  useEffect(() => {
    if (isFirstRun.current) return;
    const view = focus ? registry.view : "front";
    const isCloseUp = typeof view === "number";
    mode.current = isCloseUp ? "focus" : view;
    frameModeRef.current(FOCUS_DURATION);
    if (isCloseUp && view !== 1) zoomByRef.current(view);
  }, [focus, request]);

  useEffect(() => {
    if (isFirstRun.current) {
      isFirstRun.current = false;
      mode.current = focus ? "focus" : "front";
      frameModeRef.current(0);
      return;
    }
    mode.current = "front";
    frameModeRef.current(FOCUS_DURATION);
    // Only the silhouette matters here; the focus has its own effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [silhouette]);

  useEffect(() => {
    const destination = () => animation.current?.to ?? getCurrentPose();
    registry.controller = {
      orbitBy(dx, dy) {
        const p = destination();
        mode.current = "custom";
        const elevation = clampElevation(p.elevation + dy);
        goTo({ ...p, azimuth: p.azimuth - dx, elevation }, BUTTON_DURATION);
      },
      zoomBy,
      viewSide(side) {
        const isFromBehind = Math.cos(getCurrentPose().azimuth) < 0;
        mode.current = side === "back" || (side === "current" && isFromBehind) ? "back" : "front";
        frameModeRef.current(FOCUS_DURATION);
      },
      poseForCapture(aspectRatio) {
        const before = { position: camera.position.clone(), orbitState: camera.quaternion.clone() };
        const { aspect, near, zoom } = camera;
        const view = camera.view && { ...camera.view };
        camera.view = null;
        camera.zoom = 1;
        camera.layers.disable(OUTLINE_LAYER);
        const fov = MathUtils.degToRad(camera.fov);
        const { right, up, back } = getCameraBasis(FRONT);
        let e: ReturnType<typeof framePoints>;
        if (aspectRatio === undefined) {
          const halfSize = [right, up].map((axis) => {
            const v = points.map((p) => p[0] * axis[0] + p[1] * axis[1] + p[2] * axis[2]);
            return (Math.max(...v) - Math.min(...v)) / 2 + IMAGE_PADDING;
          });
          aspectRatio = halfSize[0]! / halfSize[1]!;
          const paddedPoints = points.flatMap((p) =>
            [-IMAGE_PADDING, IMAGE_PADDING].map(
              (f) => p.map((v, i) => v + f * (right[i]! + up[i]!)) as Vector3Tuple,
            ),
          );
          e = framePoints(paddedPoints, FRONT, { fov, aspectRatio }, 0);
        } else e = framePoints(points, FRONT, { fov, aspectRatio });
        const target = new Vector3(...e.target);
        camera.position
          .set(...back)
          .multiplyScalar(e.distance)
          .add(target);
        camera.lookAt(target);
        camera.aspect = aspectRatio;
        camera.near = Math.max(5, e.distance - 1000);
        camera.updateProjectionMatrix();
        return () => {
          camera.position.copy(before.position);
          camera.quaternion.copy(before.orbitState);
          Object.assign(camera, { aspect, near, view, zoom });
          camera.layers.enable(OUTLINE_LAYER);
          camera.updateProjectionMatrix();
        };
      },
    };
    return () => {
      registry.controller = null;
    };
  }, [camera, goTo, getCurrentPose, zoomBy, points]);

  useEffect(() => {
    camera.layers.enable(HALO_LAYER);
    camera.layers.enable(OUTLINE_LAYER);
  }, [camera]);

  /** One frame of the finale, measured from the view it ends on. */
  const playFinaleFrame = (t: number, timeline: Timeline) => {
    animation.current = null;
    mode.current = "front";
    const d = cameraOffsetAt(t, timeline);
    orbitState.current = { zoom: 1, lift: 0 };
    const lookPoint = axis[0].map((v, i) => lerp(v, axis[1][i]!, d.axis));
    applyOffset([offset[0] * d.placement, offset[1] * d.placement]);
    placeCamera({
      target: fullView.target.map((v, i) => lerp(v, lookPoint[i]!, d.follow)) as Vector3Tuple,
      distance: fullDistance * d.scale,
      azimuth: FRONT.azimuth + d.azimuth,
      elevation: FRONT.elevation + d.elevation,
    });
  };

  useFrame((_, delta) => {
    const { show } = registry;
    const t = show ? now() - show.start : 0;
    // While the light goes out, the camera stays where the person left it.
    if (show && show.skip === null && t < show.timeline.blackout) return invalidate();
    const isPlaying = show !== null && show.skip === null && !show.isFree;
    if (isPlaying) playFinaleFrame(t, show.timeline);
    const [x, y] = currentOffset.current;
    const [dx, dy] = [offset[0] - x, offset[1] - y];
    // Outside editing the wall fades out, and the person's view stays as it is.
    const shouldFit =
      mode.current === "custom" &&
      size.width >= ORBIT_FIT_MIN_WIDTH &&
      environmentUniforms.uBackdrop.value > 0.5;
    const fit = shouldFit
      ? computeOrbitFit(points, fullView, getCurrentPose(), lens)
      : NO_ORBIT_FIT;
    const height =
      (size.height * Math.tan(lens.fov / 2)) / Math.tan(MathUtils.degToRad(camera.fov) / 2);
    const g = orbitState.current;
    const [dz, ds] = [fit.zoom - g.zoom, (fit.lift * height) / 2 - g.lift];
    if (isPlaying) invalidate();
    else if (dx !== 0 || dy !== 0 || dz !== 0 || ds !== 0) {
      // The scene does not draw while idle: the first interval after a pause does not count.
      const k = 1 - Math.exp(-10 * Math.min(delta, 1 / 30));
      const kd = Math.hypot(dx, dy) < 0.5 ? 1 : k;
      const kg = Math.abs(dz) < 0.0005 && Math.abs(ds) < 0.5 ? 1 : k;
      orbitState.current =
        kg === 1
          ? { zoom: fit.zoom, lift: (fit.lift * height) / 2 }
          : { zoom: g.zoom + dz * kg, lift: g.lift + ds * kg };
      applyOffset(kd === 1 ? [...offset] : [x + dx * kd, y + dy * kd]);
      invalidate();
    }
    const a = animation.current;
    if (a) {
      const now = performance.now();
      if (a.start < 0) a.start = now;
      const t = Math.min(1, (now - a.start) / a.duration);
      const k = easeInOutCubic(t);
      if (t === 1) animation.current = null;
      placeCamera({
        target: a.from.target.map((v, i) => lerp(v, a.to.target[i]!, k)) as Vector3Tuple,
        azimuth: lerp(a.from.azimuth, a.to.azimuth, k),
        elevation: lerp(a.from.elevation, a.to.elevation, k),
        // Interpolating the logarithm makes the zoom speed look constant.
        distance: Math.exp(lerp(Math.log(a.from.distance), Math.log(a.to.distance), k)),
      });
      invalidate();
    }
    // Near plane close to the part: depth has to resolve tenths of a millimeter.
    const target = controls.current?.target;
    if (target) {
      const distance = camera.position.distanceTo(target);
      const near = Math.max(5, distance - 1000);
      if (Math.abs(near - camera.near) > 1) {
        camera.near = near;
        camera.far = Math.max(12_000, distance + 2000);
        camera.updateProjectionMatrix();
      }
    }
  });

  const bounds = useMemo(() => {
    const axis = (i: number) => points.map((p) => p[i]!);
    return [0, 1, 2].map((i) => [Math.min(...axis(i)), Math.max(...axis(i))] as const);
  }, [points]);

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.12}
      rotateSpeed={0.8}
      zoomSpeed={0.9}
      minDistance={MIN_DISTANCE}
      maxDistance={fullDistance * 1.6}
      minPolarAngle={Math.PI / 2 - MAX_ELEVATION}
      maxPolarAngle={Math.PI / 2 + MAX_ELEVATION}
      onStart={() => {
        if (registry.show) registry.show.isFree = true;
        animation.current = null;
        mode.current = "custom";
      }}
      onChange={() => {
        adaptiveResolution.handleMove();
        // Two-finger dragging must not lose sight of the guitar.
        const target = controls.current?.target;
        if (!target || animation.current) return;
        target.set(
          MathUtils.clamp(target.x, ...bounds[0]!),
          MathUtils.clamp(target.y, ...bounds[1]!),
          MathUtils.clamp(target.z, ...bounds[2]!),
        );
      }}
    />
  );
}

export const getFullDpr = () => Math.min(window.devicePixelRatio || 1, 2);

/** Resolution lowered by movement; null when it is full. */
let reducedDpr: number | null = null;
/**
 * For the Canvas: a re-render in the middle of a movement must not restore the resolution early.
 */
export const getCurrentDpr = () => reducedDpr ?? getFullDpr();

/** Lowers the resolution while the camera moves and restores it when it stops. */
function useAdaptiveResolution() {
  const get = useThree((s) => s.get);
  const state = useRef({
    factor: 0.75,
    returning: 0,
    lastTime: 0,
    slowFrames: 0,
    isMoving: false,
    lastPosition: new Vector3(),
  });

  const applyDpr = useCallback(
    (dpr: number) => {
      const { gl, scene, camera, setDpr, viewport } = get();
      reducedDpr = dpr < getFullDpr() ? dpr : null;
      if (Math.abs(viewport.dpr - dpr) < 0.01) return;
      setDpr(dpr);
      // Resizing clears the canvas: redrawing right away avoids a blank frame.
      gl.render(scene, camera);
    },
    [get],
  );

  useEffect(() => {
    const e = state.current;
    return () => {
      clearTimeout(e.returning);
      reducedDpr = null;
    };
  }, []);

  return useMemo(
    () => ({
      handleMove() {
        const e = state.current;
        const { camera } = get();
        // The end of the damping lasts about 2 s in invisible steps: not worth holding back
        // sharpness for.
        const minStep = camera.position.length() * 0.0008;
        const movedDistance = e.lastPosition.distanceTo(camera.position);
        e.lastPosition.copy(camera.position);
        if (movedDistance < minStep) return;
        const now = performance.now();
        const step = now - e.lastTime;
        e.lastTime = now;
        // Slow device: after a few late frames, reduce further. The threshold sits above 33 ms: on
        // low battery the browser caps at 30 frames per second, and that is not lateness.
        const isPlaying = registry.show !== null || registry.returning !== null;
        if ((e.isMoving || isPlaying) && step > 40 && step < 200) e.slowFrames++;
        if (e.slowFrames > 8 && e.factor > 0.5) {
          e.factor = 0.5;
          e.isMoving = false;
        }
        // Resizing the canvas costs a frame: during the finale and the return, only on slow
        // devices.
        if (isPlaying && e.factor > 0.5) return;
        if (!e.isMoving) {
          e.isMoving = true;
          const dpr = Math.max(Math.min(1, getFullDpr()), getFullDpr() * e.factor);
          // Outside the `change` event, which fires in the middle of the controls update.
          queueMicrotask(() => applyDpr(dpr));
        }
        clearTimeout(e.returning);
        const restoreResolution = () => {
          // If it dropped during the finale, restore it only at the end: one stutter must not
          // become two.
          if (registry.show || registry.returning) {
            e.returning = window.setTimeout(restoreResolution, 180);
            return;
          }
          e.isMoving = false;
          e.slowFrames = 0;
          applyDpr(getFullDpr());
        };
        e.returning = window.setTimeout(restoreResolution, 180);
      },
    }),
    [applyDpr, get],
  );
}
