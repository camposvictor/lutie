import { MeshBasicMaterial, PerspectiveCamera, WebGLRenderTarget } from "three";
import { registry } from "./registry";

let target: WebGLRenderTarget | null = null;
let white: MeshBasicMaterial | null = null;
let pixels = new Uint8Array(0);
let camera: PerspectiveCamera | null = null;
let isReading = false;

const findContactShadow = () => registry.state?.get().scene.getObjectByName("contact-shadow");

/** Changes whenever the guitar moves on screen; "" while there is none. */
export function getScreenPose(): string {
  const current = registry.state?.camera;
  if (!current) return "";
  current.updateMatrixWorld();
  return [...current.matrixWorld.elements, ...current.projectionMatrix.elements]
    .map((v) => v.toFixed(3))
    .join();
}

/**
 * The guitar as it is on screen now, on a small grid, top to bottom: 255 where it covers. null: the
 * scene does not exist yet, or another cutout is on its way. The read does not wait for the GPU:
 * doing it on the spot held the frame for more than 10 ms.
 */
export async function cutOutGuitar(width: number, height: number): Promise<Uint8Array | null> {
  const { state } = registry;
  if (!state || isReading) return null;
  const { gl, scene, camera: current } = state.get();
  white ??= new MeshBasicMaterial({ color: "#fff", toneMapped: false });
  target ??= new WebGLRenderTarget(width, height);
  target.setSize(width, height);
  if (pixels.length !== width * height * 4) pixels = new Uint8Array(width * height * 4);
  // A copy without the glow and backdrop layers: only the parts.
  camera ??= new PerspectiveCamera();
  camera.copy(current as PerspectiveCamera, false);
  camera.layers.set(0);

  const shadow = findContactShadow();
  const { background, overrideMaterial } = scene;
  const wasShadowVisible = shadow?.visible ?? false;
  const shadowMapNeedsUpdate = gl.shadowMap.needsUpdate;
  gl.shadowMap.needsUpdate = false;
  if (shadow) shadow.visible = false;
  scene.background = null;
  scene.overrideMaterial = white;
  gl.setRenderTarget(target);
  gl.clear();
  gl.render(scene, camera);
  gl.setRenderTarget(null);
  scene.background = background;
  scene.overrideMaterial = overrideMaterial;
  if (shadow) shadow.visible = wasShadowVisible;
  gl.shadowMap.needsUpdate = shadowMapNeedsUpdate;

  isReading = true;
  try {
    await gl.readRenderTargetPixelsAsync(target, 0, 0, width, height, pixels);
  } catch {
    return null;
  } finally {
    isReading = false;
  }
  const coverage = new Uint8Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      coverage[y * width + x] = pixels[((height - 1 - y) * width + x) * 4 + 3]!;
  return coverage;
}

/** On the poster the guitar is cut out: the soft shadow around it would smudge the outline. */
export function showContactShadow(isVisible: boolean): void {
  const shadow = findContactShadow();
  if (shadow) shadow.visible = isVisible;
  registry.state?.invalidate();
}
