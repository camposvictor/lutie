import { t } from "../design/language";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Margin } from "../scene/index";
import { returnStageAt, skipStageAt, stageAt, TIMELINES, RETURN_TIMELINE } from "../scene/timeline";
import { saveDesign, useDesign } from "../state/index";
import { withScene } from "./sceneClient";
import { shareLinkFor } from "./share";
import { announce } from "./notifications";
import { createChoreography } from "./choreography";
import { createSummaryHistory } from "./summaryHistory";
import { prefersReducedMotion, showWholeGuitar } from "./editorLogic";
import type { LightMood } from "./Stage";
import { dimsRoom } from "./themes";

type Moment = "building" | "show" | "final";
/** "low", "small" and "tiny": phone in portrait, up to 700, 600 and 500 px tall. */
export type LayoutSize = "wide" | "short" | "narrow" | "low" | "small" | "tiny";

/**
 * What is mounted on screen. The motion does not depend on these switches: it is a function of time
 * in `src/scene/timeline.ts`, followed by the camera, the lights and, through `choreography.ts`,
 * the page.
 */
export type Act =
  | "editing"
  /** The interface and the light go away. */
  | "fadingOut"
  /** From the rim light to the guitar's push-in. The summary is already mounted, off-screen. */
  | "rimLight"
  /** The summary rises and stays. */
  | "burst"
  /** The summary drops and the light dims. */
  | "returning"
  /** The editing interface comes back. */
  | "arriving";

/** Px the interface covers around the guitar, from the blackout to the summary. */
const MARGINS: Record<LayoutSize, Margin> = {
  wide: { top: 52, right: 60, base: 306, left: 60 },
  short: { top: 44, right: 40, base: 284, left: 40 },
  narrow: { top: 58, right: 4, base: 400, left: 4 },
  // The name sits next to the way back, and the guitar below both.
  low: { top: 66, right: 4, base: 366, left: 4 },
  small: { top: 62, right: 4, base: 336, left: 4 },
  tiny: { top: 50, right: 4, base: 322, left: 4 },
};

/** Half of the fade used for reduced motion. */
const VEIL_MS = 240;
/** A double click on Finalizar must not skip what it just asked for. */
const TAP_DELAY_MS = 600;

/** There is only one stage per page. */
const editorRoot = () => document.querySelector<HTMLElement>(".editor");

export interface FinaleState {
  /**
   * "building" shows the editing interface; in the other two it is gone and `Finale` runs the
   * screen.
   */
  moment: Moment;
  act: Act;
  lightMood: LightMood;
  /** Spread on the `.editor` element: the finale's CSS depends on these attributes. */
  dataAttributes: Record<`data-${string}`, string | undefined>;
  /**
   * The guitar's margin outside editing; null while editing. `safeEdges`: the device's safe areas.
   */
  margin: (
    size: LayoutSize,
    isLandscape: boolean,
    safeEdges: { top: number; base: number; left: number },
  ) => Margin | null;
  startFinale: () => void;
  skip: () => void;
  /** Tap anywhere on the stage or on Pular: waits out a double click on Finalizar. */
  skipOnTap: () => void;
  backToEditing: () => void;
  /** First light, once the guitar is ready. */
  lightUp: () => void;
  /** Body or headstock change: the light dims for a moment and covers the swap. */
  dimForShapeChange: () => void;
}

const MOMENT_BY_ACT: Record<Act, Moment> = {
  editing: "building",
  fadingOut: "building",
  rimLight: "show",
  burst: "final",
  returning: "final",
  arriving: "building",
};

/**
 * Everything that happens between Finalizar and returning to editing. `onExit` returns the camera
 * and keyboard focus to the step the user was on.
 */
export function useFinale({ onExit }: { onExit: () => void }): FinaleState {
  const [lightMood, setLightMood] = useState<LightMood>("off");
  const [act, setAct] = useState<Act>("editing");
  const [isVeiled, setIsVeiled] = useState(false);
  const start = useRef(0);
  const timers = useRef<number[]>([]);
  const [choreography] = useState(createChoreography);
  const moment = MOMENT_BY_ACT[act];
  const isShowRunning = act === "fadingOut" || moment === "show";

  const after = useCallback((ms: number, callback: () => void) => {
    timers.current.push(window.setTimeout(callback, ms));
  }, []);
  const clearTimers = useCallback(() => {
    for (const r of timers.current) clearTimeout(r);
    timers.current = [];
  }, []);
  useEffect(() => clearTimers, [clearTimers]);
  useEffect(() => choreography.stop, [choreography]);

  /** The summary mounts in the dark and joins the sequence already under way. */
  useLayoutEffect(() => {
    const root = editorRoot();
    if (act === "editing") choreography.stop();
    else if (root) choreography.animatePage(root);
  }, [act, choreography]);

  // Only after the interface mounts: on a busy machine, waiting one frame is not enough.
  useEffect(() => {
    if (act === "arriving")
      editorRoot()
        ?.querySelector<HTMLElement>(".editor-top-bar .editor-primary-button")
        ?.focus({ preventScroll: true });
  }, [act]);

  /** No camera or choreography: fades out, swaps and fades back in. */
  const fadeThroughVeil = (swap: () => void) => {
    setIsVeiled(true);
    after(VEIL_MS, swap);
    after(2 * VEIL_MS, () => setIsVeiled(false));
  };

  /** False if it was not the right time. */
  const startFinale = (): boolean => {
    if ((act !== "editing" && act !== "arriving") || isVeiled) return false;
    saveDesign(useDesign.getState().design);
    clearTimers();
    if (prefersReducedMotion()) {
      fadeThroughVeil(() => {
        setLightMood("lit");
        setAct("burst");
        showWholeGuitar();
      });
      return true;
    }
    const root = editorRoot();
    if (!root) return false;
    const timeline = TIMELINES.full;
    const startTime = performance.now();
    start.current = startTime;
    const led = dimsRoom(root);
    // Finishing halfway through the return starts from the backdrop's current darkness.
    const initialDarkness = choreography.now()?.darkness ?? 0;
    choreography.start(
      {
        start: startTime,
        duration: timeline.summary + timeline.paper + 700,
        frame: (t) => {
          const p = stageAt(t, timeline, led);
          return t < timeline.blackout
            ? { ...p, darkness: Math.max(p.darkness, initialDarkness) }
            : p;
        },
      },
      root,
    );
    useDesign.getState().setFocus(null);
    setLightMood("off");
    setAct("fadingOut");
    announce(t("Apresentando a sua guitarra"));
    // Releasing the focus also moved the camera: the finale comes afterwards and takes it over.
    withScene((c) => c.playFinale(timeline, startTime));
    after(timeline.blackout, () => setAct("rimLight"));
    // Without 3D there is no light to stage: the drawing appears in silhouette, then lights up.
    if (!root.querySelector(".editor-canvas canvas")) {
      after(timeline.backlight, () => setLightMood("backlight"));
      after(timeline.burst, () => setLightMood("lit"));
    }
    after(timeline.summary, () => {
      setLightMood("lit");
      setAct("burst");
    });
    return true;
  };

  const skip = useCallback(() => {
    clearTimers();
    withScene((c) => c.skipFinale());
    const root = editorRoot();
    const from = choreography.now();
    if (root && from) {
      const led = dimsRoom(root);
      choreography.start(
        {
          start: performance.now(),
          duration: 1100,
          frame: (t) => skipStageAt(t, from, led),
        },
        root,
      );
    }
    setLightMood("lit");
    setAct("burst");
  }, [choreography, clearTimers]);
  const skipOnTap = () => {
    if (performance.now() - start.current > TAP_DELAY_MS) skip();
  };

  useEffect(() => {
    if (!isShowRunning) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      skip();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isShowRunning, skip]);

  /** False if it was not the right time. */
  const backToEditing = (): boolean => {
    if (act !== "burst" || isVeiled) return false;
    clearTimers();
    if (prefersReducedMotion()) {
      fadeThroughVeil(() => {
        setAct("editing");
        onExit();
      });
      return true;
    }
    const root = editorRoot();
    const startTime = performance.now();
    const from = choreography.now();
    if (root && from)
      choreography.start(
        { start: startTime, duration: RETURN_TIMELINE.end, frame: (t) => returnStageAt(t, from) },
        root,
      );
    withScene((c) => c.fadeThroughBlack(startTime));
    setAct("returning");
    after(RETURN_TIMELINE.swap, () => {
      setAct("arriving");
      onExit();
    });
    after(RETURN_TIMELINE.end, () => setAct("editing"));
    return true;
  };

  // The device's Back and Forward move between the editor and the summary.
  const latestActions = useRef({ startFinale, backToEditing, skip, isShowRunning });
  useEffect(() => {
    latestActions.current = { startFinale, backToEditing, skip, isShowRunning };
  });
  const [summaryHistory] = useState(() =>
    createSummaryHistory({
      link: () => shareLinkFor(useDesign.getState().design),
      // During the animation, Back only cuts it short: leaving the animation does not mean giving
      // up the guitar.
      onBack: () => {
        if (latestActions.current.isShowRunning) {
          latestActions.current.skip();
          return false;
        }
        return latestActions.current.backToEditing();
      },
      onForward: () => latestActions.current.startFinale(),
    }),
  );
  useEffect(() => summaryHistory.listen(), [summaryHistory]);
  useEffect(() => {
    const isEditing = act === "editing" || act === "returning" || act === "arriving";
    summaryHistory.sync(isEditing ? "editor" : "summary");
  }, [act, summaryHistory]);

  const lightUp = useCallback(() => setLightMood("lit"), []);
  const dimForShapeChange = useCallback(() => {
    if (prefersReducedMotion()) return;
    clearTimers();
    setAct("editing");
    setLightMood("half");
    after(170, () => setLightMood("lit"));
  }, [after, clearTimers]);

  return {
    moment,
    act,
    lightMood,
    dataAttributes: {
      "data-moment": moment,
      "data-light-mood": lightMood,
      "data-act": act,
      "data-veiled": isVeiled ? "" : undefined,
    },
    margin: (size, isLandscape, safeEdges) => {
      if (moment === "building") return null;
      if (isLandscape)
        return {
          top: 20 + safeEdges.top,
          right: Math.round(innerWidth * 0.51),
          base: 16 + safeEdges.base,
          left: 8 + safeEdges.left,
        };
      const m = MARGINS[size];
      return {
        ...m,
        top: m.top + safeEdges.top,
        base: m.base + safeEdges.base,
        left: m.left + safeEdges.left,
      };
    },
    startFinale: () => void startFinale(),
    skip,
    skipOnTap,
    backToEditing: () => void backToEditing(),
    lightUp,
    dimForShapeChange,
  };
}
