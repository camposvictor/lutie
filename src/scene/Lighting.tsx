import { useThree } from "@react-three/fiber";
import { memo, useLayoutEffect } from "react";
import {
  Color,
  CubeCamera,
  DoubleSide,
  HalfFloatType,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Scene,
  WebGLCubeRenderTarget,
  type WebGLRenderer,
} from "three";
import type { Vector3Tuple } from "../models/manifest";

/** The studio's light panels, facing the guitar. */
const LIGHT_PANELS: { strength: number; position: Vector3Tuple; size: [number, number] }[] = [
  { strength: 2.2, position: [-3, 5, 6], size: [8, 5] },
  { strength: 1, position: [6, 1, 4], size: [3, 8] },
  { strength: 1.6, position: [2, 4, -7], size: [9, 6] },
  { strength: 1, position: [-6, -1, -4], size: [3, 8] },
];

/** What the plastic reflects, rendered once. */
function renderStudioEnvironment(gl: WebGLRenderer): WebGLCubeRenderTarget {
  const target = new WebGLCubeRenderTarget(256, { type: HalfFloatType });
  const studio = new Scene();
  studio.background = new Color("#8c8c8c");
  const plate = new PlaneGeometry(1, 1);
  const materials = LIGHT_PANELS.map(({ strength, position, size }) => {
    const material = new MeshBasicMaterial({ side: DoubleSide, toneMapped: false });
    material.color.multiplyScalar(strength);
    const mesh = new Mesh(plate, material);
    mesh.position.set(...position);
    mesh.scale.set(...size, 1);
    mesh.lookAt(0, 0, 0);
    studio.add(mesh);
    return material;
  });
  const { autoClear } = gl;
  gl.autoClear = true;
  new CubeCamera(0.1, 1000, target).update(gl, studio);
  gl.autoClear = autoClear;
  plate.dispose();
  for (const m of materials) m.dispose();
  return target;
}

/**
 * White studio, no HDRI. Intensities are calibrated so a front-facing surface receives light 1:
 * that way Neutral tone mapping returns almost exactly the material's hex.
 */
export const StudioLighting = memo(function StudioLighting() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useLayoutEffect(() => {
    const target = renderStudioEnvironment(gl);
    scene.environment = target.texture;
    return () => {
      scene.environment = null;
      target.dispose();
    };
  }, [gl, scene]);
  return (
    <>
      <directionalLight
        castShadow
        intensity={1.95}
        position={[-700, 900, 1500]}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-750}
        shadow-camera-right={750}
        shadow-camera-top={750}
        shadow-camera-bottom={-750}
        shadow-camera-near={600}
        shadow-camera-far={3200}
        shadow-normalBias={0.8}
        shadow-bias={-0.0004}
        shadow-radius={3}
        shadow-intensity={0.75}
      />
      <directionalLight intensity={1.8} position={[600, 700, -1500]} />
    </>
  );
});
