import { Color, PerspectiveCamera, type Scene, type WebGLRenderer } from "three";
import {
  litVectorUniform,
  BACKGROUND_COLORS,
  setEnvironment,
  environmentUniforms,
  stageUniforms,
  showUniforms,
} from "./environment";
import { registry } from "./registry";

interface CaptureOptions {
  /** With the editing wall behind, in high resolution and framed tightly around the guitar. */
  studio?: boolean;
}

const MAX_SIDE = 2400;
const MIN_SIDE = 800;
const DEFAULT_ASPECT = 4 / 3;

/** Sets the canvas to the largest size the device accepts, up to the one requested. */
function fitCanvasSize(gl: WebGLRenderer, aspectRatio: number, requestedSize: number): void {
  const ctx = gl.getContext();
  const [maxX, maxY] = ctx.getParameter(ctx.MAX_VIEWPORT_DIMS) as Int32Array;
  let longSide = Math.min(
    requestedSize,
    ctx.getParameter(ctx.MAX_RENDERBUFFER_SIZE) as number,
    maxX!,
    maxY!,
  );
  gl.setPixelRatio(1);
  for (;;) {
    // Even numbers: the photo joins four parts, each with half the side.
    const [width, height] = [Math.min(1, aspectRatio), 1 / Math.max(1, aspectRatio)].map(
      (ratio) => 2 * Math.round((longSide * ratio) / 2),
    ) as [number, number];
    gl.setSize(width, height, false);
    // When short on memory, the browser hands over a smaller canvas than requested, and the image
    // would come out cropped.
    const fits = ctx.drawingBufferWidth === width && ctx.drawingBufferHeight === height;
    if (fits || longSide <= MIN_SIDE) return;
    longSide = Math.max(MIN_SIDE, Math.round(longSide * 0.75));
  }
}

/**
 * Draws at twice the resolution and scales down, for smooth edges. It goes in four parts the size
 * of the image: the GPU never holds the whole large version.
 */
function renderSupersampled(
  gl: WebGLRenderer,
  scene: Scene,
  camera: PerspectiveCamera,
): HTMLCanvasElement {
  const { width, height } = gl.domElement;
  const photo = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = photo.getContext("2d");
  if (!ctx) throw new Error("The browser did not produce the image");
  const [halfWidth, halfHeight] = [width / 2, height / 2];
  for (const [x, y] of [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ] as const) {
    camera.setViewOffset(2 * width, 2 * height, x * width, y * height, width, height);
    gl.render(scene, camera);
    ctx.drawImage(gl.domElement, x * halfWidth, y * halfHeight, halfWidth, halfHeight);
  }
  return photo;
}

/**
 * Image of the whole guitar, from the front and on the light background, whatever the current view.
 */
export async function capturePNG({ studio = false }: CaptureOptions = {}): Promise<Blob> {
  const { state, controller, poseBackdrop } = registry;
  if (!state || !controller) throw new Error("The 3D scene is not ready yet");
  const { gl, scene, camera, size } = state.get();
  const dpr = gl.getPixelRatio();

  const { background } = scene;
  const { uBackdrop } = environmentUniforms;
  // Finale and stage lights: the image uses only the studio ones.
  const lights = [showUniforms.uShow, stageUniforms.uStage, uBackdrop];
  const before = lights.map((u) => u.value);
  const litBefore = litVectorUniform.value;
  const restoreCamera = controller.poseForCapture(studio ? undefined : DEFAULT_ASPECT);
  let hideBackdrop: (() => void) | undefined;
  let blob: Promise<Blob>;
  try {
    scene.background = new Color(BACKGROUND_COLORS.light);
    hideBackdrop = studio ? poseBackdrop?.() : undefined;
    for (const u of lights) if (u !== uBackdrop || !hideBackdrop) u.value = 0;
    litVectorUniform.value = litBefore.map(() => 1);
    setEnvironment("light");
    let image = gl.domElement;
    if (studio && camera instanceof PerspectiveCamera) {
      fitCanvasSize(gl, camera.aspect, MAX_SIDE);
      image = renderSupersampled(gl, scene, camera);
    } else {
      fitCanvasSize(gl, DEFAULT_ASPECT, 1600);
      gl.render(scene, camera);
    }
    // The browser copies the pixels during this very call; only the compression is asynchronous.
    blob = new Promise<Blob>((resolve, reject) =>
      image.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("The browser did not produce the image"))),
        "image/png",
      ),
    );
  } finally {
    // All in the same frame: the person does not see the swap.
    restoreCamera();
    scene.background = background;
    lights.forEach((u, i) => (u.value = before[i]!));
    litVectorUniform.value = litBefore;
    hideBackdrop?.();
    setEnvironment(registry.environment);
    gl.setPixelRatio(dpr);
    gl.setSize(size.width, size.height, false);
    gl.render(scene, camera);
  }
  return blob;
}
