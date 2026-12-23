/**
 * The only place where the editor loads the 3D scene. Dynamic import: three stays out of the
 * initial load.
 */
export const loadScene = () => import("../scene/index");

type SceneModule = Awaited<ReturnType<typeof loadScene>>;

/**
 * If the scene failed to load, the stage already shows the notice; the camera button simply does
 * nothing.
 */
export function withScene(action: (scene: SceneModule) => void) {
  loadScene().then(action, () => undefined);
}
