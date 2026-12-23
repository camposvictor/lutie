/** The finale poster: ink printed around the guitar that is on screen. */
import { now, registry } from "../../../scene/registry";
import { prefersReducedMotion } from "../../editorLogic";
import type { loadScene } from "../../sceneClient";
import type { Act } from "../../useFinale";
import { measureDistances } from "./distance";
import { drawCrowd, HANDS } from "./hands";
import { BLACK, prepareInk, prepareTexture, rgb } from "./ink";
import type { Inks } from "./inks";

type SceneModule = Pick<
  Awaited<ReturnType<typeof loadScene>>,
  "cutOutGuitar" | "getScreenPose" | "showContactShadow"
>;

const STEP_MS = 1000 / 12;
/** While the guitar moves the cutout follows it; the drawing stays at 12 frames per second. */
const CUTOUT_STEP_MS = 1000 / 30;
/** Steps of the ink pass, and how many come before the motion calms down. */
const PASS_STEPS = 10;
const PARTY_STEPS = 26;
/** Once calm: a new drawing every so many steps. */
const CALM_INTERVAL = 4;
/** With nobody around, the poster stops. */
const REST_MS = 45_000;
/** Longest side of the cutout grid. */
const GRID = 360;

const NO_INK = [...rgb(BLACK), ...rgb(BLACK), ...rgb(BLACK)];

export function createPoster(
  canvas: HTMLCanvasElement,
  { cutOutGuitar, getScreenPose, showContactShadow }: SceneModule,
  tableTop: () => number,
) {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false });
  const u = gl && prepareInk(gl, true);
  if (!gl || !u) return null;
  prepareTexture(gl, u, 0, "uSilhouette");
  prepareTexture(gl, u, 1, "uCrowd");
  gl.uniform3fv(u("uBlack"), rgb(BLACK));
  gl.uniform3fv(u("uPrevious[0]"), NO_INK);
  gl.uniform2f(u("uNotice"), 9e3, 9e3);

  const crowd = document.createElement("canvas");
  const g = crowd.getContext("2d")!;
  const jumps = Array.from({ length: HANDS }, () => 0);
  let inks = NO_INK;
  let act: Act = "editing";
  let [width, height] = [0, 0];
  let [columns, rows] = [0, 0];
  let pose = "";
  let [frame, steps, steppedAt, cutAt, request, movedAt] = [0, 0, 0, 0, 0, 0];

  const progress = () => Math.min(1, steps / PASS_STEPS);

  const measure = () => {
    [width, height] = [canvas.clientWidth, canvas.clientHeight];
    if (!width) return;
    const k = Math.min(devicePixelRatio, 1.5, 2000 / Math.max(width, height));
    canvas.width = Math.round(width * k);
    canvas.height = Math.round(height * k);
    gl.viewport(0, 0, canvas.width, canvas.height);
    const m = Math.min(1, 1100 / width);
    crowd.width = Math.round(width * m);
    crowd.height = Math.round(height * m);
    const scale = GRID / Math.max(width, height);
    [columns, rows] = [Math.round(width * scale), Math.round(height * scale)];
    gl.uniform2f(u("uScreen"), canvas.width, canvas.height);
    gl.uniform1f(u("uHeight"), height);
    gl.uniform1f(u("uWidth"), width);
    pose = "";
  };

  /** Distance from each point to the guitar, and its center, size and direction. */
  const cutOut = async () => {
    const nextPose = getScreenPose();
    if (!width || nextPose === pose) return false;
    const [columnsBefore, widthBefore] = [columns, width];
    const coverage = await cutOutGuitar(columns, rows);
    // While the read was on its way, the screen may have been resized or the poster removed.
    if (!coverage || gl.isContextLost() || columnsBefore !== columns || widthBefore !== width)
      return false;
    pose = nextPose;
    const distances = new Float32Array(coverage.length);
    let [n, sx, sy, sxx, syy, sxy] = [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < distances.length; i++) {
      const isInside = coverage[i]! > 110;
      distances[i] = isInside ? 0 : 1e6;
      if (!isInside) continue;
      const [x, y] = [i % columns, Math.floor(i / columns)];
      n++;
      sx += x;
      sy += y;
      sxx += x * x;
      syy += y * y;
      sxy += x * y;
    }
    if (n === 0) return false;
    measureDistances(distances, columns, rows);
    const cell = width / columns;
    for (let i = 0; i < distances.length; i++) distances[i]! *= cell;
    gl.activeTexture(gl.TEXTURE0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, columns, rows, 0, gl.RED, gl.FLOAT, distances);
    const [mx, my] = [sx / n, sy / n];
    const [vx, vy, vxy] = [sxx / n - mx * mx, syy / n - my * my, sxy / n - mx * my];
    // Main axis of the shape: the direction of the neck, always up or to the right.
    let direction = Math.atan2(2 * vxy, vx - vy) / 2;
    if (Math.sin(direction) > 0.35) direction -= Math.PI;
    const spread = (vx + vy) / 2 + Math.hypot((vx - vy) / 2, vxy);
    const length = Math.sqrt(spread) * 3.6 * cell;
    const [ex, ey] = [Math.cos(direction), Math.sin(direction)];
    const [cx, cy] = [(mx + 0.5) * cell, (my + 0.5) * cell];
    gl.uniform2f(u("uSun"), cx, cy);
    gl.uniform2f(u("uAxis"), ex, ey);
    gl.uniform1f(u("uArt"), length);
    // Where the ink starts from: past the tip of the neck.
    const tip = [cx + ex * length * 0.35, cy + ey * length * 0.35];
    gl.uniform2fv(u("uButton[0]"), Array.from({ length: 5 }, () => tip).flat());
    return true;
  };

  const print = (open: number) => {
    if (!width) return;
    const table = tableTop();
    const m = crowd.width / width;
    // The crowd rises last.
    const missing = (1 - Math.min(1, Math.max(0, (open - 0.4) / 0.6))) ** 2;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, crowd.width, crowd.height);
    g.setTransform(m, 0, 0, m, 0, missing * height * 0.45 * m);
    drawCrowd(g, width, height, table, frame, jumps);
    gl.activeTexture(gl.TEXTURE1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, crowd);
    gl.uniform1f(u("uTable"), table);
    gl.uniform1f(u("uFrame"), frame);
    gl.uniform1f(u("uOpen"), open);
    gl.uniform3fv(u("uInk[0]"), inks);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  /** The ink comes in on the burst of the choreography, or right away for whoever skipped. */
  const isTime = (time: number) => {
    const { show } = registry;
    if (show) return show.skip !== null || time - show.start >= show.timeline.burst;
    return act === "burst";
  };
  const follow = async () => {
    if ((await cutOut()) && request) print(progress());
  };
  const tick = () => {
    request = requestAnimationFrame(tick);
    const time = now();
    if (!isTime(time)) return;
    let isNew = false;
    if (prefersReducedMotion()) {
      isNew = steps < PARTY_STEPS;
      steps = PARTY_STEPS;
    } else if (time - steppedAt >= STEP_MS - 4 && time - movedAt < REST_MS) {
      steppedAt = time;
      steps++;
      if (steps <= PARTY_STEPS || steps % CALM_INTERVAL === 0) {
        frame++;
        isNew = true;
      }
    }
    if (isNew || time - cutAt >= CUTOUT_STEP_MS - 4) {
      cutAt = time;
      void follow();
    }
    if (isNew) print(progress());
  };
  const stop = () => {
    cancelAnimationFrame(request);
    request = 0;
  };
  const wake = () => {
    movedAt = now();
  };
  const resizeObserver = new ResizeObserver(() => {
    measure();
    print(progress());
    void follow();
  });
  resizeObserver.observe(canvas);
  const gestures = ["pointermove", "pointerdown", "keydown", "wheel"] as const;
  for (const gesture of gestures) addEventListener(gesture, wake, { passive: true });

  return {
    setInks({ field, deep, outline }: Inks) {
      inks = [field, deep, outline].flatMap(rgb);
    },
    goTo(next: Act) {
      act = next;
      const isOnStage = next === "fadingOut" || next === "rimLight" || next === "burst";
      if (next === "fadingOut" || !isOnStage)
        showContactShadow(next === "editing" || next === "arriving");
      if (isOnStage) {
        if (prefersReducedMotion()) showContactShadow(false);
        wake();
        request ||= requestAnimationFrame(tick);
        return;
      }
      stop();
      if (next === "returning") return;
      // Back to editing, the backdrop already covers: the paper goes black for the next time.
      steps = 0;
      print(0);
    },
    dispose() {
      stop();
      showContactShadow(true);
      resizeObserver.disconnect();
      for (const gesture of gestures) removeEventListener(gesture, wake);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
export type Poster = NonNullable<ReturnType<typeof createPoster>>;
