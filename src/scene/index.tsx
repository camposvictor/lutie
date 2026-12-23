import { Canvas, type RootState } from "@react-three/fiber";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { NeutralToneMapping } from "three";
import { type PartGroup } from "../design";
import { useDesign } from "../state/index";
import { BACKGROUND_COLORS, setEnvironment, type Environment, showUniforms } from "./environment";
import { getCurrentDpr } from "./Camera";
import type { Margin } from "./framing";
import { Guitar } from "./Guitar";
import { StudioLighting } from "./Lighting";
import type { BackdropOptions } from "./Backdrop";
import { registry } from "./registry";
import type { Timeline } from "./timeline";
import { useModelSets, type LoadFailure } from "./useModelSets";

export { capturePNG } from "./capture";
export { cutOutGuitar, getScreenPose, showContactShadow } from "./cutout";
export type { Environment } from "./environment";
export type { BackdropOptions, BackdropPainting } from "./Backdrop";
export type { Margin } from "./framing";
export { hasHollowModel, useHasHollowModel } from "../models/availability";
/**
 * Plays the finale and ends on the whole guitar, from the front. While it lasts, the other camera
 * commands have no effect. It does not honor `prefers-reduced-motion`: that is up to the caller.
 */
export function playFinale(timeline: Timeline, start = performance.now()): void {
  const initialLight = showUniforms.uMainLight.value;
  registry.show = { timeline, start, initialLight, skip: null, isFree: false };
  registry.returning = null;
  registry.controller?.viewSide("front");
  registry.state?.invalidate();
}
/** Dims the light and brings it back up, so that the screen changes in the dark. */
export function fadeThroughBlack(start = performance.now()): void {
  registry.show = null;
  registry.returning = { start, initialLight: Math.min(1, showUniforms.uMainLight.value) };
  registry.state?.invalidate();
}
/** Takes the show to its end in one short movement. */
export function skipFinale(): void {
  if (!registry.show || registry.show.skip !== null) return;
  registry.show.skip = performance.now();
  registry.controller?.viewSide("front");
  registry.state?.invalidate();
}

export type { LoadFailure } from "./useModelSets";

/** factor > 1 zooms in; < 1 zooms out. */
export const zoomBy = (factor: number): void => registry.controller?.zoomBy(factor);
/** Whole guitar, from the front. */
export const viewFront = (): void => viewWhole("front");
/** Whole guitar, from the back. */
export const viewBack = (): void => viewWhole("back");
function viewWhole(side: "front" | "back"): void {
  registry.view = side;
  registry.controller?.viewSide(side);
}

/**
 * Takes the camera to the part in focus, even if the person has turned the guitar since. `zoom`
 * below 1 leaves room around it. The focus itself is the caller's: a part that no longer has it, or
 * that the current guitar does not have, is ignored.
 */
export function frameGroup(group: PartGroup, zoom = 1): void {
  registry.view = zoom;
  registry.frameGroup?.(group);
}

/**
 * Highlights a part without touching the camera or the focus, for hovering over the list; null
 * clears it. Touch screens have no preview: the finger already picks.
 */
export const highlight = (group: PartGroup | null): void => {
  if (group === null || !matchMedia("(hover: none)").matches) registry.highlight?.(group);
};

/** Consecutive context losses before giving up on 3D. */
const MAX_CONTEXT_LOSSES = 3;

interface SceneProps {
  /** Text describing the current guitar; becomes the canvas's `aria-label`. */
  description: string;
  /** Shown in place of the 3D when there is no WebGL. */
  fallback?: ReactNode;
  /** A part failed to load; the previous one stays on screen. */
  onFailure?: (failure: LoadFailure) => void;
  /** The guitar appeared for the first time. */
  onReady?: () => void;
  /** The mouse moved to another part of the 3D; null when it left the guitar. */
  onHover?: (group: PartGroup | null) => void;
  /**
   * "transparent" lets the CSS behind the canvas show through. The exported image is always solid.
   */
  background?: "solid" | "transparent";
  /** "dark" turns on a rim light and boosts the LED, for dark backgrounds. */
  environment?: Environment;
  /** Px covered by the interface on each side: the guitar is centered in what is left. */
  margin?: Margin;
  /** Studio wall with light and shadow, behind the guitar. Requires `background="transparent"`. */
  backdrop?: BackdropOptions;
}

const NO_MARGIN: Margin = { top: 0, right: 0, base: 0, left: 0 };

let webgl: boolean | undefined;
function hasWebGL(): boolean {
  if (webgl === undefined) {
    const context = document.createElement("canvas").getContext("webgl2");
    webgl = context !== null;
    context?.getExtension("WEBGL_lose_context")?.loseContext();
  }
  return webgl;
}

export function Scene({
  description,
  fallback = null,
  onFailure,
  onReady,
  onHover,
  background = "solid",
  environment = "light",
  margin = NO_MARGIN,
  backdrop,
}: SceneProps) {
  const design = useDesign((s) => s.design);
  const { assembly, manifest, isComplete } = useModelSets(design, onFailure);
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [contextLosses, setContextLosses] = useState(0);
  /**
   * Which canvas is on screen. It only grows: resetting the losses must not rebuild a healthy 3D
   * scene.
   */
  const [canvasGeneration, setCanvasGeneration] = useState(0);

  const onReadyRef = useRef(onReady);
  useEffect(() => {
    onReadyRef.current = onReady;
  }, [onReady]);
  const hasNotified = useRef(false);
  const handleReady = useCallback(() => {
    if (hasNotified.current) return;
    hasNotified.current = true;
    // Waits for the frame to be painted, for callers that swap the static image for the 3D.
    requestAnimationFrame(() => requestAnimationFrame(() => onReadyRef.current?.()));
  }, []);

  useEffect(() => {
    canvas?.setAttribute("role", "img");
    canvas?.setAttribute("aria-label", description);
  }, [canvas, description]);

  useLayoutEffect(() => {
    registry.environment = environment;
    setEnvironment(environment);
    registry.state?.invalidate();
  }, [environment]);

  // Lost context (phone out of memory, tab in the background): mount a new canvas.
  useEffect(() => {
    if (!canvas) return;
    let delayTimer = 0;
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      delayTimer = window.setTimeout(() => {
        setContextLosses((n) => n + 1);
        setCanvasGeneration((n) => n + 1);
      }, 300);
    };
    canvas.addEventListener("webglcontextlost", handleContextLost);
    return () => {
      clearTimeout(delayTimer);
      canvas.removeEventListener("webglcontextlost", handleContextLost);
    };
  }, [canvas]);
  useEffect(() => {
    if (contextLosses === 0 || contextLosses > MAX_CONTEXT_LOSSES) return;
    const id = window.setTimeout(() => setContextLosses(0), 60_000);
    return () => clearTimeout(id);
  }, [contextLosses]);

  const handleCreated = useCallback((state: RootState) => {
    registry.state = state;
    setCanvas(state.gl.domElement);
  }, []);
  useEffect(
    () => () => {
      registry.state = null;
    },
    [],
  );

  if (!hasWebGL() || contextLosses > MAX_CONTEXT_LOSSES) return <>{fallback}</>;

  const color = background === "solid" ? BACKGROUND_COLORS[environment] : null;
  return (
    <Canvas
      key={canvasGeneration}
      frameloop="demand"
      dpr={getCurrentDpr()}
      shadows="percentage"
      gl={{ antialias: true, toneMapping: NeutralToneMapping, powerPreference: "high-performance" }}
      camera={{ fov: 26, near: 100, far: 12_000, position: [0, 0, 3000] }}
      style={{ position: "absolute", inset: 0, background: color ?? "transparent" }}
      onCreated={handleCreated}
    >
      {color && <color attach="background" args={[color]} />}
      <StudioLighting />
      <GuitarWhenComplete isComplete={isComplete}>
        {manifest && (
          <Guitar
            assembly={assembly}
            manifest={manifest}
            margin={margin}
            backdrop={backdrop}
            onHover={onHover}
            onReady={handleReady}
          />
        )}
      </GuitarWhenComplete>
    </Canvas>
  );
}

/**
 * The first appearance waits for every part. After that, a part that fails does not hide the rest.
 */
function GuitarWhenComplete({
  isComplete,
  children,
}: {
  isComplete: boolean;
  children: ReactNode;
}) {
  const [hasAppeared, setHasAppeared] = useState(false);
  if (isComplete && !hasAppeared) setHasAppeared(true);
  return hasAppeared || isComplete ? children : null;
}
