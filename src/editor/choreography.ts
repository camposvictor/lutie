import type { StageState } from "../scene/timeline";

/**
 * Drives the page from the same clock as the camera and the lights. The animations are created at
 * the start, with the lights off, already pinned to the time the sequence began: nothing is set up
 * during the burst, and the browser only moves layers that are ready. Only opacity and transform
 * are animated.
 */
export interface Sequence {
  /** `performance.now()` at the start. */
  start: number;
  duration: number;
  frame: (t: number) => StageState;
}

/** Motion between two steps is linear: the easing comes from the timeline. */
const STEP = 20;

interface AnimationTarget {
  selector: string;
  pseudo?: string;
  frame: (p: StageState, el: HTMLElement) => Keyframe;
}

const ANIMATION_TARGETS: AnimationTarget[] = [
  { selector: ".editor-background", pseudo: "::after", frame: (p) => ({ opacity: p.darkness }) },
  {
    selector: ".editor-background",
    frame: (p) => ({ transform: `scale(${1 + 0.025 * p.backdrop})` }),
  },
  { selector: ".editor-stage-screen", frame: (p) => ({ opacity: p.engravedName }) },
  { selector: ".editor-skip", frame: (p) => ({ opacity: p.skip }) },
  { selector: ".editor-back-to-editing", frame: (p) => ({ opacity: p.line(0) * p.paper }) },
  {
    selector: ".editor-summary",
    frame: (p) => ({ transform: `translateY(calc((100% + 24px) * ${(1 - p.paper).toFixed(5)}))` }),
  },
  {
    selector: ".editor-summary [data-turn]",
    frame: (p, el) => {
      const k = p.line(Number(el.dataset.turn));
      return { opacity: k, transform: `translateY(${(14 * (1 - k)).toFixed(3)}px)` };
    },
  },
];

/**
 * Drops the middle steps of every still stretch: the motion is the same, and the browser gets
 * dozens of keyframes per element instead of hundreds.
 */
function dropRedundantFrames(frames: Keyframe[]): Keyframe[] {
  const keys = frames.map((q) => `${q.opacity} ${q.transform}`);
  const end = frames.length - 1;
  return frames
    .map((q, i) => ({ ...q, offset: i / end }))
    .filter((_, i) => i === 0 || i === end || keys[i] !== keys[i - 1] || keys[i] !== keys[i + 1]);
}

export function createChoreography() {
  let sequence: Sequence | null = null;
  let animationsByElement = new Map<Element, Map<string, Animation>>();

  const stop = () => {
    for (const animationsByTarget of animationsByElement.values())
      for (const a of animationsByTarget.values()) a.cancel();
    animationsByElement = new Map();
    sequence = null;
  };

  /**
   * Animates whatever is on screen and has no animation yet. Can be called again after each mount.
   */
  const animatePage = (root: HTMLElement) => {
    if (!sequence) return;
    const { start, duration, frame } = sequence;
    const steps = Math.ceil(duration / STEP);
    const frames = Array.from({ length: steps + 1 }, (_, i) => frame((i / steps) * duration));
    for (const { selector, pseudo, frame: toKeyframe } of ANIMATION_TARGETS)
      for (const el of root.querySelectorAll<HTMLElement>(selector)) {
        const key = `${selector}${pseudo ?? ""}`;
        const elementAnimations = animationsByElement.get(el) ?? new Map<string, Animation>();
        if (elementAnimations.has(key)) continue;
        const a = el.animate(dropRedundantFrames(frames.map((p) => toKeyframe(p, el))), {
          duration: duration,
          fill: "both",
          pseudoElement: pseudo,
        });
        a.startTime = start;
        animationsByElement.set(el, elementAnimations.set(key, a));
      }
  };

  return {
    stop,
    animatePage,
    start(next: Sequence, root: HTMLElement) {
      stop();
      sequence = next;
      animatePage(root);
    },
    /** The current state of the stage; null outside the sequence. */
    now: () => sequence && sequence.frame(performance.now() - sequence.start),
  };
}
