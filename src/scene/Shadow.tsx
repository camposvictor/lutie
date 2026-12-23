import { useFrame, useThree } from "@react-three/fiber";
import { memo, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  Color,
  Mesh,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type Group,
  type Texture,
  type WebGLRenderer,
} from "three";
import { environmentUniforms } from "./environment";

/**
 * Contact shadow on a plane behind the guitar, as if it lay on the workbench. drei's
 * `ContactShadows` only works lying flat at the origin: the plane it uses for blurring does not
 * follow the rotation. Here the plane is vertical, and the shadow is only redone when the
 * silhouette changes.
 */
const RESOLUTION = 512;
/**
 * Clearance behind the guitar, and the height above which a part no longer casts a shadow, in mm.
 */
const CLEARANCE = 6;
const REACH = 110;

const VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
varying vec3 vView;
varying vec3 vFront;
void main() {
  vUv = uv;
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  vView = -p.xyz;
  vFront = normalMatrix * normal;
  gl_Position = projectionMatrix * p;
}`;

const createSilhouetteMaterial = () =>
  new ShaderMaterial({
    blending: NoBlending,
    vertexShader: VERTEX_SHADER,
    fragmentShader: /* glsl */ `
      void main() { gl_FragColor = vec4(1.0 - gl_FragCoord.z, 0.0, 0.0, 1.0); }`,
  });

const createBlurMaterial = () =>
  new ShaderMaterial({
    blending: NoBlending,
    depthTest: false,
    depthWrite: false,
    uniforms: { uMap: { value: null as Texture | null }, uStep: { value: new Vector2() } },
    vertexShader:
      "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec2 uStep;
      varying vec2 vUv;
      void main() {
        float sum = 0.0;
        float weight = 0.0;
        for (int i = -12; i <= 12; i++) {
          float w = exp(-float(i * i) / 50.0);
          sum += texture2D(uMap, vUv + uStep * float(i)).r * w;
          weight += w;
        }
        gl_FragColor = vec4(sum / weight, 0.0, 0.0, 1.0);
      }`,
  });

function createResources() {
  const target = () => new WebGLRenderTarget(RESOLUTION, RESOLUTION);
  const uNearBlur = { value: null as Texture | null };
  const uFarBlur = { value: null as Texture | null };
  const createPlaneMaterial = (back: boolean) =>
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        uNearBlur,
        uFarBlur,
        ...environmentUniforms,
        uColor: { value: new Color("#2a2620") },
        uBacklight: { value: new Color("#c9d3e6") },
        uBack: { value: back ? 1 : 0 },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: /* glsl */ `
      uniform sampler2D uNearBlur;
      uniform sampler2D uFarBlur;
      uniform vec3 uColor;
      uniform vec3 uBacklight;
      uniform float uDark;
      uniform float uBackdrop;
      uniform float uBack;
      varying vec2 vUv;
      varying vec3 vView;
      varying vec3 vFront;
      void main() {
        // The light comes from the upper left: the diffuse part slides down and to the right. The
        // silhouette was captured from behind; seen from the front, it has to be mirrored.
        vec2 p = vUv + vec2(-0.004, 0.006);
        vec2 l = vUv + vec2(-0.012, 0.018);
        float nearShadow = texture2D(uNearBlur, vec2(mix(1.0 - p.x, p.x, uBack), p.y)).r;
        float farShadow = texture2D(uFarBlur, vec2(mix(1.0 - l.x, l.x, uBack), l.y)).r;
        float facing = smoothstep(0.1, 0.6, dot(normalize(vView), normalize(vFront)));
        vec2 edge = smoothstep(vec2(0.0), vec2(0.06), vUv) * smoothstep(vec2(0.0), vec2(0.06), 1.0 - vUv);
        // The back has no part shadows to separate it from the background: its own is firmer.
        float a = (nearShadow * 0.32 + farShadow * 0.4) * (1.0 + 0.4 * uBack);
        // In the dark the shadow is invisible; a faint light behind the silhouette separates it
        // from the background.
        float centered = texture2D(uFarBlur, vec2(mix(1.0 - vUv.x, vUv.x, uBack), vUv.y)).r;
        float noise = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
        a = mix(a, max(centered * 0.36 + noise / 128.0 * step(0.004, centered), 0.0), uDark);
        gl_FragColor = vec4(mix(uColor, uBacklight, uDark), a * facing * edge.x * edge.y * (1.0 - uBackdrop));
        #include <colorspace_fragment>
      }`,
    });
  const quad = new Mesh(new PlaneGeometry(2, 2), createBlurMaterial());
  quad.frustumCulled = false;
  return {
    front: createPlaneMaterial(false),
    back: createPlaneMaterial(true),
    uNearBlur,
    uFarBlur,
    plane: new PlaneGeometry(1, 1),
    silhouette: createSilhouetteMaterial(),
    quad,
    scene: new Scene().add(quad),
    camera: new OrthographicCamera(),
    raw: target(),
    scratch: target(),
    nearBlur: target(),
    farBlur: target(),
  };
}
type Resources = ReturnType<typeof createResources>;

function renderBlur(
  gl: WebGLRenderer,
  r: Resources,
  from: WebGLRenderTarget,
  to: WebGLRenderTarget,
  step: number,
) {
  const { uMap, uStep } = r.quad.material.uniforms;
  for (const [source, destination, x, y] of [
    [from, r.scratch, step, 0],
    [r.scratch, to, 0, step],
  ] as const) {
    uMap!.value = source.texture;
    uStep!.value.set(x, y);
    gl.setRenderTarget(destination);
    gl.render(r.scene, r.camera);
  }
}

interface Props {
  /** Changes whenever the silhouette does; only then are the shadows redone. */
  version: string;
  center: [number, number];
  side: number;
  backZ: number;
  top: number;
}

export const ContactShadow = memo(function ContactShadow({
  version,
  center,
  side,
  backZ,
  top,
}: Props) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const planes = useRef<Group>(null);
  const needsRedraw = useRef(true);
  const r = useMemo(createResources, []);
  const [x, y] = center;
  const z = backZ - CLEARANCE;

  useLayoutEffect(() => {
    needsRedraw.current = true;
    // The lights do not move: the shadow map, too, only changes with the silhouette.
    gl.shadowMap.autoUpdate = false;
    gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [gl, invalidate, version, x, y, z, side]);

  useEffect(
    () => () => {
      for (const target of [r.raw, r.scratch, r.nearBlur, r.farBlur]) target.dispose();
      for (const m of [r.front, r.back, r.silhouette, r.quad.material, r.plane, r.quad.geometry])
        m.dispose();
    },
    [r],
  );

  useFrame(({ scene }) => {
    if (!needsRedraw.current || !planes.current) return;
    needsRedraw.current = false;
    const { camera } = r;
    const half = side / 2;
    Object.assign(camera, {
      left: -half,
      right: half,
      top: half,
      bottom: -half,
      near: 0,
      far: REACH,
    });
    camera.updateProjectionMatrix();
    // Looks from the workbench at the guitar; the image comes out mirrored in X and the plane's
    // shader undoes it.
    camera.position.set(x, y, z);
    camera.rotation.set(0, Math.PI, 0);
    camera.updateMatrixWorld();

    const { background, overrideMaterial } = scene;
    const shadowMapNeedsUpdate = gl.shadowMap.needsUpdate;
    gl.shadowMap.needsUpdate = false;
    planes.current.visible = false;
    scene.background = null;
    scene.overrideMaterial = r.silhouette;
    gl.setRenderTarget(r.raw);
    gl.render(scene, camera);
    scene.background = background;
    scene.overrideMaterial = overrideMaterial;
    planes.current.visible = true;

    renderBlur(gl, r, r.raw, r.nearBlur, 0.8 / RESOLUTION);
    renderBlur(gl, r, r.raw, r.farBlur, 2.2 / RESOLUTION);
    renderBlur(gl, r, r.farBlur, r.farBlur, 2.2 / RESOLUTION);
    gl.setRenderTarget(null);
    gl.shadowMap.needsUpdate = shadowMapNeedsUpdate;
    r.uNearBlur.value = r.nearBlur.texture;
    r.uFarBlur.value = r.farBlur.texture;
  });

  // One plane behind and one in front; each is only visible from the opposite side.
  return (
    <group ref={planes} name="contact-shadow">
      <mesh
        geometry={r.plane}
        material={r.front}
        position={[x, y, z]}
        scale={[side, side, 1]}
        renderOrder={-1}
        raycast={() => null}
      />
      <mesh
        geometry={r.plane}
        material={r.back}
        position={[x, y, top + CLEARANCE]}
        rotation-y={Math.PI}
        scale={[side, side, 1]}
        renderOrder={-1}
        raycast={() => null}
      />
    </group>
  );
});
