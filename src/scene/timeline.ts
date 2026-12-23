/**
 * Finale timeline: everything here is a function of time, in ms from the start, without three.
 * The interface uses the same marks for the CSS and the summary.
 */
export interface Timeline {
  /** The editor's light and backdrop (420 ms) are already off, which hides the camera cut. */
  blackout: number;
  /** The rim light leaves the foot of the body and reaches the tip. */
  rimLight: [start: number, end: number];
  /** The five frets, one by one. */
  countdown: { start: number; step: number };
  backlight: number;
  burst: number;
  /** How long the guitar takes to come forward, counted from the burst. */
  pushIn: number;
  /** The summary starts to rise, with the guitar almost still. */
  summary: number;
  /** How long the summary takes to rise. */
  paper: number;
  /** End of the light and camera moves; the last summary lines are still settling. */
  end: number;
}

export const TIMELINES = {
  full: {
    blackout: 480,
    rimLight: [580, 1780],
    countdown: { start: 1760, step: 170 },
    backlight: 2680,
    burst: 3260,
    pushIn: 1600,
    summary: 4260,
    paper: 900,
    end: 4880,
  },
} as const satisfies Record<string, Timeline>;

/** Duration of the shortcut taken when the user skips. */
export const SKIP_DURATION = 520;

/** Back to the editor: paper drops, light dims, the screen swaps in the dark, light rises. */
export const RETURN_TIMELINE = { swap: 460, end: 1200 } as const;

export interface GuitarLights {
  /** Front light. 1 = the usual one. */
  mainLight: number;
  /** Where the rim light is: 0 = foot of the body; 1 = tip. Overshoots both ends. */
  rimPosition: number;
  strength: number;
  /** What stays lit on the outline where it has passed. */
  trail: number;
  /** Each fret's own light, from the tip towards the body, with the strum bar's last. */
  lit: number[];
  /** Brief glow over the opaque fret. */
  glow: number[];
}

export const FULL_LIGHTS: GuitarLights = {
  mainLight: 1,
  rimPosition: 2,
  strength: 0,
  trail: 0,
  lit: [1, 1, 1, 1, 1, 1],
  glow: [0, 0, 0, 0, 0],
};

const progressBetween = (t: number, from: number, to: number) =>
  Math.min(1, Math.max(0, (t - from) / (to - from)));
/** Starts and ends at rest. */
const smoothstep = (t: number, from: number, to: number) => {
  const k = progressBetween(t, from, to);
  return k * k * (3 - 2 * k);
};
/** Starts without a jerk and arrives slowly: the same profile for the guitar and the paper. */
const arrive = (t: number, from: number, duration: number) =>
  Math.min(
    1,
    smoothTrack(t, [
      [from + duration * 0.25, 0, duration * 0.25],
      [from + duration * 0.5625, 1, duration * 0.4375],
    ]),
  );
const decay = (t: number, from: number, halfLife: number) =>
  t < from ? 1 : 0.5 ** ((t - from) / halfLife);

export function lightsAt(t: number, r: Timeline): GuitarLights {
  const fadingOut = 1 - smoothstep(t, 0, r.blackout * 0.9);
  // The light rises along with the push-in and gets there first.
  const burst = smoothstep(t, r.burst, r.burst + r.pushIn * 0.52);
  const [start, end] = r.rimLight;
  const k = progressBetween(t, start, end);
  // Leaves slowly, sweeps across and slows down at the tip.
  const rimPosition = -0.12 + 1.24 * (k * k * k * (k * (k * 6 - 15) + 10));
  const countdownTrail = 0.2 - 0.09 * smoothstep(t, end, r.backlight);
  const trail =
    (countdownTrail + 0.4 * smoothstep(t, r.backlight, r.backlight + 380)) *
    smoothstep(t, start, start + 200) *
    (1 - smoothstep(t, r.burst, r.burst + r.pushIn * 0.6));
  const turn = (i: number) => r.countdown.start + i * r.countdown.step;
  return {
    mainLight: Math.max(fadingOut, burst),
    rimPosition,
    strength: smoothstep(t, start, start + 160) * (1 - smoothstep(t, end - 120, end + 160)),
    trail,
    lit: [0, 1, 2, 3, 4, 5].map((i) =>
      Math.max(
        fadingOut,
        i === 5
          ? smoothstep(t, r.backlight, r.backlight + 300)
          : smoothstep(t, turn(i), turn(i) + 110),
      ),
    ),
    glow: [0, 1, 2, 3, 4].map((i) => {
      const rise = smoothstep(t, turn(i), turn(i) + 60);
      return (
        rise *
        (0.16 + 0.84 * decay(t, turn(i) + 60, 95)) *
        (1 - smoothstep(t, r.burst, r.burst + r.pushIn * 0.4))
      );
    }),
  };
}

export function mixLights(a: GuitarLights, b: GuitarLights, k: number): GuitarLights {
  const m = (x: number, y: number) => x + (y - x) * k;
  return {
    mainLight: m(a.mainLight, b.mainLight),
    rimPosition: a.rimPosition,
    strength: m(a.strength, b.strength),
    trail: m(a.trail, b.trail),
    lit: a.lit.map((v, i) => m(v, b.lit[i]!)),
    glow: a.glow.map((v, i) => m(v, b.glow[i]!)),
  };
}

/** Guitar light on return: dims to near dark, then rises. `initialLight`: its starting level. */
export function returnLightsAt(t: number, initialLight: number): GuitarLights {
  const dip =
    smoothstep(t, 0, RETURN_TIMELINE.swap - 40) -
    smoothstep(t, RETURN_TIMELINE.swap + 40, RETURN_TIMELINE.end);
  const k =
    (1 - 0.95 * dip) * (initialLight + (1 - initialLight) * smoothstep(t, 0, RETURN_TIMELINE.swap));
  return { ...FULL_LIGHTS, mainLight: k, lit: FULL_LIGHTS.lit.map(() => k) };
}

/** Everything outside the canvas. All values from 0 to 1. */
export interface StageState {
  /** Shadow over the backdrop. */
  darkness: number;
  engravedName: number;
  /** How far the backdrop has moved closer. */
  backdrop: number;
  /** 0 = the summary is off screen; 1 = in place. */
  paper: number;
  /** One summary line, by order. */
  line: (turn: number) => number;
  skip: number;
}

/** With the LED on, the backdrop stays darker so the fret light shows. */
const getFinalDarkness = (led: boolean) => (led ? 0.3 : 0);

export function stageAt(t: number, r: Timeline, led: boolean): StageState {
  const backlightDarkness = led ? 0.55 : 0.34;
  // The dark lifts slightly while the frets count down.
  const countdownLift = 0.16 * smoothstep(t, r.countdown.start, r.backlight);
  return {
    darkness:
      smoothstep(t, 0, r.blackout * 0.85) -
      countdownLift -
      (1 - 0.16 - backlightDarkness) * smoothstep(t, r.backlight, r.backlight + 420) -
      (backlightDarkness - getFinalDarkness(led)) *
        smoothstep(t, r.burst, r.burst + r.pushIn * 0.52),
    engravedName:
      0.8 * smoothstep(t, r.backlight, r.backlight + 420) +
      0.2 * smoothstep(t, r.burst, r.burst + r.pushIn * 0.5),
    backdrop: arrive(t, r.burst, r.pushIn),
    paper: arrive(t, r.summary, r.paper),
    line: (turn) => arrive(t, r.summary + r.paper * 0.3 + turn * 26, 540),
    // Enters after the editor toolbar has left: on mobile both occupy the same corner.
    skip: smoothstep(t, 180, 360) * (1 - smoothstep(t, r.summary - 220, r.summary)),
  };
}

/** User skipped: whatever was on stage glides to the end, and the paper rises right behind. */
export function skipStageAt(t: number, from: StageState, led: boolean): StageState {
  const k = smoothstep(t, 0, SKIP_DURATION);
  const m = (a: number, b: number) => a + (b - a) * k;
  return {
    darkness: m(from.darkness, getFinalDarkness(led)),
    engravedName: m(from.engravedName, 1),
    backdrop: m(from.backdrop, 1),
    paper: arrive(t, 80, 760),
    line: (turn) => arrive(t, 260 + turn * 22, 460),
    skip: 0,
  };
}

/** `from`: the state when the user asked to return, even if the summary was still rising. */
export function returnStageAt(t: number, from: StageState): StageState {
  return {
    darkness:
      from.darkness +
      (1 - from.darkness) * smoothstep(t, 0, RETURN_TIMELINE.swap - 40) -
      smoothstep(t, RETURN_TIMELINE.swap + 40, RETURN_TIMELINE.end),
    engravedName: from.engravedName * (1 - smoothstep(t, 0, RETURN_TIMELINE.swap - 100)),
    backdrop: t < RETURN_TIMELINE.swap ? from.backdrop : 0,
    paper: from.paper * (1 - smoothstep(t, 0, RETURN_TIMELINE.swap - 20)),
    line: (turn) => from.line(turn) + (1 - from.line(turn)) * smoothstep(t, 0, 200),
    skip: 0,
  };
}

/** Difference between the current camera and the final view's. */
export interface CameraOffset {
  azimuth: number;
  elevation: number;
  /** Multiplies the distance: below 1 is closer. */
  scale: number;
  /** How much the camera looks at the `axis` point instead of the guitar's center. */
  follow: number;
  /** Point along the guitar: 0 = foot of the body; 1 = tip. */
  axis: number;
  /** 0 = center of the screen; 1 = center of the space the summary leaves free. */
  placement: number;
}

/** A corner of the path: when, value, and how long before and after it the curve takes to turn. */
type Corner = readonly [t: number, value: number, bend: number];

/** Ramp of slope 1 starting at 0; with `w`, the slope changes gradually between -w and w. */
const ramp = (x: number, w: number) => {
  if (x <= -w) return 0;
  if (x >= w) return x;
  return x < 0 ? (x + w) ** 3 / (6 * w * w) : x + (w - x) ** 3 / (6 * w * w);
};

/**
 * Polyline with rounded corners. Position, velocity and acceleration are continuous, and the value
 * never overshoots the corners. A corner with bend 0 is a velocity cut: only usable in the dark.
 */
export function smoothTrack(t: number, corners: readonly Corner[]): number {
  let value = corners[0]![1];
  let before = 0;
  corners.forEach(([time, v, bend], i) => {
    const next = corners[i + 1];
    const after = next ? (next[1] - v) / (next[0] - time) : 0;
    value += (after - before) * ramp(t - time, bend);
    before = after;
  });
  return value;
}

export function cameraOffsetAt(t: number, r: Timeline): CameraOffset {
  const { blackout, backlight, burst, pushIn } = r;
  const tip = r.rimLight[1];
  /** Starts moving at the burst and stops smoothly `pushIn` ms later. Same timings as `arrive`. */
  const trackToEnd = (before: readonly Corner[], windUp: number, end: number) =>
    smoothTrack(t, [
      ...before,
      [burst + pushIn * 0.25, windUp, pushIn * 0.25],
      [burst + pushIn * 0.5625, end, pushIn * 0.4375],
    ]);
  return {
    azimuth: trackToEnd(
      [
        [blackout, -0.62, 0],
        [tip, -0.4, 450],
      ],
      -0.2,
      0,
    ),
    elevation: trackToEnd([[blackout, 0.16, 0]], 0.045, 0),
    // Close while the light sweeps; pulls back on the countdown to wind up; pushes in on the burst.
    scale: trackToEnd(
      [
        [blackout, 0.7, 0],
        [tip - 60, 0.76, 380],
        [backlight + 40, 1.06, 380],
      ],
      1.095,
      1,
    ),
    follow: smoothTrack(t, [
      [tip - 60, 0.6, 380],
      [backlight + 40, 0, 380],
    ]),
    axis: smoothTrack(t, [
      [blackout, 0.2, 0],
      [tip, 0.78, 450],
    ]),
    placement: smoothTrack(t, [
      [blackout, 0.35, 0],
      [tip - 60, 0.45, 380],
      [backlight + 40, 1, 380],
    ]),
  };
}
