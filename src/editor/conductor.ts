import type { StageColors, StageFraming, ShowStage } from "../scene/showStage";
import { now, registry } from "../scene/registry";
import { setSpotlightStrength } from "../scene/environment";
import {
  setStageEnabled,
  getStageLight,
  setStageMoment,
  type StageMoment,
} from "../scene/liveStage";
import { STAGE_LIT, STAGE_OFF, type StageLight } from "../scene/stageTimeline";
import { prefersReducedMotion } from "./editorLogic";
import type { Act } from "./useFinale";

/** Stage pixels per page pixel. It is smoke: nobody sees the difference, and the GPU feels it. */
const RESOLUTION = 0.6;
/** In the summary the smoke moves slowly: half the frames are enough. */
const CALM_FRAME_INTERVAL = 30;
/** With nobody around, the smoke settles and the page stops drawing. */
const IDLE_DELAY = 45_000;
const SETTLE_DURATION = 4_000;
/** A frame longer than this is lag, not a screen running at 30 frames per second on low battery. */
const SLOW_FRAME_MS = 40;

const smoothstep = (k: number) => {
  const t = Math.min(1, Math.max(0, k));
  return t * t * (3 - 2 * t);
};

const STAGE_MOMENT_BY_ACT: Record<Act, StageMoment> = {
  editing: "outside",
  fadingOut: "entering",
  rimLight: "entering",
  burst: "lit",
  returning: "leaving",
  arriving: "outside",
};

/** Drives the light and the smoke from the camera's clock and decides when drawing is worth it. */
export function createConductor(
  stage: ShowStage,
  canvas: HTMLCanvasElement,
  /** Where the guitar and the letters are, at the current screen size. */
  getStageFraming: () => StageFraming,
  /** The smoke's own time, for whatever moves outside the canvas. */
  onTick: (time: number) => void,
) {
  let colors: StageColors | null = null;
  let act: Act = "editing";
  let light: StageLight = STAGE_OFF;
  let frame = 0;
  let lastTime = 0;
  let time = 40;
  let calmness = 0;
  let lastActivityAt = 0;
  let slowFrames = 0;
  let scale = 1;
  /** The color or framing changed: adjust on the next frame, once the page has been laid out. */
  let needsMeasure = false;

  const resize = () => {
    const { clientWidth, clientHeight } = canvas;
    if (clientWidth === 0) return;
    needsMeasure = false;
    const k = Math.min(RESOLUTION, 1200 / Math.max(clientWidth, clientHeight)) * scale;
    stage.resize(Math.round(clientWidth * k), Math.round(clientHeight * k));
    if (colors) stage.applyLook(colors, getStageFraming());
  };

  const draw = (timestamp: number) => {
    if (needsMeasure) resize();
    const step = Math.min(timestamp - lastTime, 50) / 1000;
    const isShowRunning = registry.show !== null || registry.returning !== null;
    // Slow device: fewer pixels before the guitar drops frames.
    if (
      isShowRunning &&
      timestamp - lastTime > SLOW_FRAME_MS &&
      timestamp - lastTime < 200 &&
      ++slowFrames === 5 &&
      scale === 1
    ) {
      scale = 0.6;
      resize();
    }
    lastTime = timestamp;
    light = getStageLight(timestamp);
    calmness += ((isShowRunning ? 0 : 1) - calmness) * (1 - Math.exp(-1.2 * step));
    const fatigue = smoothstep((timestamp - lastActivityAt - IDLE_DELAY) / SETTLE_DURATION);
    time += step * (1 - 0.35 * calmness) * (1 - fatigue);
    // The breathing: each spotlight at its own pace, in cycles of 9 to 16 s.
    const breathAmplitude = 0.1 * calmness;
    stage.draw(
      {
        ...light,
        spotlights: light.spotlights.map(
          (v, i) => v * (1 + breathAmplitude * Math.sin(time * (0.68 - 0.055 * i) + i * 1.9)),
        ),
      },
      time,
    );
    onTick(time);
    return fatigue < 1 || isShowRunning;
  };

  const runFrame = () => {
    frame = 0;
    if (act === "editing") return;
    const timestamp = now();
    const isCalm = act === "burst" && !registry.show && !registry.returning;
    if (isCalm && timestamp - lastTime < CALM_FRAME_INTERVAL)
      frame = requestAnimationFrame(runFrame);
    else if (draw(timestamp)) frame = requestAnimationFrame(runFrame);
  };
  const wake = () => {
    lastActivityAt = now();
    if (frame === 0 && act !== "editing" && !prefersReducedMotion()) {
      lastTime = lastActivityAt;
      frame = requestAnimationFrame(runFrame);
    }
  };
  /** A single frame, for reduced motion and for after measuring. */
  const drawStill = () => {
    light = act === "burst" ? STAGE_LIT : STAGE_OFF;
    stage.draw(light, time);
  };

  const resizeObserver = new ResizeObserver(() => {
    resize();
    // Resizing clears the canvas.
    if (prefersReducedMotion()) drawStill();
    else stage.draw(light, time);
  });
  resizeObserver.observe(canvas);
  const wakeEvents = ["pointermove", "pointerdown", "keydown", "wheel"] as const;
  for (const g of wakeEvents) addEventListener(g, wake, { passive: true });

  setStageEnabled(true);
  return {
    goToAct(next: Act) {
      act = next;
      setStageMoment(STAGE_MOMENT_BY_ACT[next], prefersReducedMotion());
      if (prefersReducedMotion()) drawStill();
      else if (next === "editing") {
        light = STAGE_OFF;
        stage.draw(light, time);
      } else wake();
    },
    applyLook(nextColors: StageColors) {
      colors = nextColors;
      setSpotlightStrength(nextColors.strength);
      needsMeasure = true;
      if (frame !== 0) return;
      resize();
      stage.draw(light, time);
    },
    stop() {
      cancelAnimationFrame(frame);
      setStageEnabled(false);
      resizeObserver.disconnect();
      for (const g of wakeEvents) removeEventListener(g, wake);
      stage.dispose();
    },
  };
}
export type Conductor = ReturnType<typeof createConductor>;

/**
 * From px, with the origin at the top left, to stage units: y from -1 to 1, x on the same scale.
 */
export const stageUnits = (width: number, height: number) => ({
  toPoint: (x: number, y: number) =>
    [(x * 2 - width) / height, 1 - (y * 2) / height] as [number, number],
  /** Half of a size. */
  half: (v: number) => v / height,
});
