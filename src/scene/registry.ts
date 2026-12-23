import type { RootState } from "@react-three/fiber";
import type { PartGroup } from "../design/types";
import type { Environment } from "./environment";
import type { Timeline } from "./timeline";

/** There is only one scene per page; the interface buttons talk to it through here. */
export interface Controller {
  orbitBy: (dx: number, dy: number) => void;
  zoomBy: (factor: number) => void;
  viewSide: (side: "front" | "back" | "current") => void;
  /**
   * Frames the whole guitar from the front and returns the undo function. Without `aspectRatio`,
   * the frame hugs the guitar with equal clearance all round; the ratio is in `camera.aspect`.
   */
  poseForCapture: (aspectRatio?: number) => () => void;
}

/**
 * View the interface asked for. The camera reads it whenever the focus changes, so the result does
 * not depend on which of the two arrives first. A number is a close-up of the focused part, at that
 * fraction of the tight framing.
 */
export type RequestedView = "front" | "back" | number;

/** Finale in progress. */
export interface RunningShow {
  timeline: Timeline;
  /** `performance.now()` at the start. */
  start: number;
  /** Light at the start: below 1 when the finale begins while the light is still rising. */
  initialLight: number;
  /** When the user skipped; from then on everything glides to the final view. */
  skip: number | null;
  /** The user grabbed the guitar: the lights carry on, the camera is theirs. */
  isFree: boolean;
}

export interface Registry {
  state: RootState | null;
  controller: Controller | null;
  view: RequestedView;
  environment: Environment;
  frameGroup: ((group: PartGroup) => void) | null;
  highlight: ((group: PartGroup | null) => void) | null;
  /** Lights the studio backdrop for an already posed camera and returns the undo function. */
  poseBackdrop: (() => () => void) | null;
  show: RunningShow | null;
  /** Start of the return to the editor, when the light dims and rises again. */
  returning: { start: number; initialLight: number } | null;
}

/** Current frame time: the same for the camera, the lights and the page animations. */
export const now = (): number => Number(document.timeline.currentTime ?? performance.now());

export const registry: Registry = {
  state: null,
  controller: null,
  view: "front",
  environment: "light",
  frameGroup: null,
  highlight: null,
  poseBackdrop: null,
  show: null,
  returning: null,
};
