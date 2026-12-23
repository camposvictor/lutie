import { useFrame, useThree } from "@react-three/fiber";
import { memo, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  Color,
  CustomBlending,
  MathUtils,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  NoBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  OrthographicCamera,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type Texture,
  type WebGLRenderer,
} from "three";
import { environmentUniforms } from "./environment";
import { framePoints, type Lens, type Margin } from "./framing";
import type { Vector3Tuple } from "../models/manifest";
import { registry } from "./registry";

/**
 * The drawing of a backdrop. Everything else (shadow, color change, presence, grain) is shared by
 * all of them.
 */
export interface BackdropPainting {
  /**
   * GLSL with `vec3 paint()`, in linear color. Available to it: `P` (mm on the wall, measured from
   * the guitar), `q` (the same, with half the screen height = 1), `A`, `B`, `C` (colors),
   * `nearShadow` and `farShadow` (firm and soft shadow, 0 to 1), `uStrength`, `uShadow`,
   * `uViewAngles`, `uScreen`, `uTexture`, `blend(a, b, t)` and `noise(p)`.
   */
  glsl: string;
  /** GLSL with `vec4 tile(vec2 uv)`: a repeating texture, drawn once on the GPU. */
  texture?: string;
  /** Where the shadow-casting light comes from, as seen from the guitar. */
  light?: Vector3Tuple;
  /** Neutral light that catches only the guitar's edges, from the upper left, 0 to 1. */
  rimLight?: number;
}

/**
 * Backdrop behind the guitar, in a single screen-sized mesh.
 *
 * The wall and the light stay still in front of the viewer; it is the guitar that turns. So
 * everything here is computed in camera space: the shadow changes shape with the orbit and grows
 * with the zoom.
 */
export interface BackdropOptions {
  painting: BackdropPainting;
  /** Colors A, B and C of the painting. */
  colors: readonly [string, string, string];
  /** How much the light brightens the wall, 0 to 1. */
  strength?: number;
  /** How much the shadow darkens, 0 to 1. */
  shadow?: number;
  /**
   * false fades the backdrop out in 420 ms and reveals what is behind the canvas. Idle, it costs
   * nothing.
   */
  isPresent?: boolean;
  /** The guitar went behind the interface, or came out from behind it. */
  onCoverChange?: (covers: boolean) => void;
}

export const BACKDROP_LAYER = 4;
const RESOLUTION = 512;
/** Gap between the deepest part of the guitar and the wall, in mm. */
const BACKDROP_GAP = 80;
/** Up, left and in front: the same direction as the light that hits the guitar. */
const DEFAULT_LIGHT: Vector3Tuple = [-0.42, 0.56, 1];
const COLOR_DURATION = 420;
const PRESENCE_DURATION = 420;

const FULLSCREEN_VERTEX_SHADER =
  "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";

function createResources() {
  const target = () => new WebGLRenderTarget(RESOLUTION, RESOLUTION);
  // R = covered; G = distance to the light's camera, where covered.
  const silhouette = new ShaderMaterial({
    blending: NoBlending,
    vertexShader:
      "void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "void main() { gl_FragColor = vec4(1.0, gl_FragCoord.z, 0.0, 1.0); }",
  });
  const blurMaterial = new ShaderMaterial({
    blending: NoBlending,
    depthTest: false,
    depthWrite: false,
    uniforms: { uMap: { value: null as Texture | null }, uStep: { value: new Vector2() } },
    vertexShader: FULLSCREEN_VERTEX_SHADER,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec2 uStep;
      varying vec2 vUv;
      void main() {
        vec2 sum = vec2(0.0);
        float weight = 0.0;
        for (int i = -10; i <= 10; i++) {
          float w = exp(-float(i * i) / 36.0);
          sum += texture2D(uMap, vUv + uStep * float(i)).rg * w;
          weight += w;
        }
        gl_FragColor = vec4(sum / weight, 0.0, 1.0);
      }`,
  });
  const quad = new Mesh<PlaneGeometry, ShaderMaterial>(new PlaneGeometry(2, 2), blurMaterial);
  quad.frustumCulled = false;
  return {
    silhouette,
    blurMaterial,
    quad,
    scene: new Scene().add(quad),
    quadCamera: new OrthographicCamera(),
    light: new OrthographicCamera(),
    raw: target(),
    scratch: target(),
    nearBlur: target(),
    farBlur: target(),
  };
}
type Resources = ReturnType<typeof createResources>;

const createUniforms = () => ({
  uNearBlur: { value: null as Texture | null },
  uFarBlur: { value: null as Texture | null },
  uTexture: { value: null as Texture | null },
  uBackdrop: environmentUniforms.uBackdrop,
  uInverseProjection: { value: new Matrix4() },
  /** Center of the guitar in camera space. */
  uCenter: { value: new Vector3() },
  /** Distance from the center of the guitar to the wall, in mm. */
  uBackdropDistance: { value: 200 },
  /** Half the screen height with the whole guitar in view, in mm. */
  uHalfHeight: { value: 500 },
  uRadius: { value: 600 },
  uLightX: { value: new Vector3() },
  uLightY: { value: new Vector3() },
  uToLight: { value: new Vector3() },
  uColors: { value: [new Color(), new Color(), new Color()] },
  uPreviousColors: { value: [new Color(), new Color(), new Color()] },
  uStrength: { value: 1 },
  uShadow: { value: 0.6 },
  /** Azimuth and elevation of the viewer. */
  uViewAngles: { value: new Vector2() },
  uScreen: { value: new Vector2(1, 1) },
  uColorProgress: { value: 1 },
});
type Uniforms = ReturnType<typeof createUniforms>;

const createPaintingMaterial = (glsl: string, uniforms: Uniforms) =>
  new ShaderMaterial({
    // Stays in the opaque queue, which is drawn first: the guitar always goes on top.
    transparent: false,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    uniforms,
    vertexShader: FULLSCREEN_VERTEX_SHADER,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNearBlur, uFarBlur, uTexture;
      uniform mat4 uInverseProjection;
      uniform vec3 uCenter, uLightX, uLightY, uToLight, uColors[3], uPreviousColors[3];
      uniform float uBackdrop, uBackdropDistance, uHalfHeight, uRadius, uStrength, uShadow, uColorProgress;
      uniform vec2 uScreen, uViewAngles;
      varying vec2 vUv;
      vec3 P, A, B, C;
      vec2 q;
      float nearShadow, farShadow;

      float hash(vec2 p) {
        vec3 a = fract(vec3(p.xyx) * 0.1031);
        a += dot(a, a.yzx + 33.33);
        return fract((a.x + a.y) * a.z);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
      }
      /** Blending square roots makes the falloff look even to the eye. */
      vec3 blend(vec3 a, vec3 b, float t) {
        vec3 c = mix(sqrt(a), sqrt(b), clamp(t, 0.0, 1.0));
        return c * c;
      }

      ${glsl}

      void main() {
        if (uBackdrop <= 0.0) discard;
        // Where this pixel's ray meets the wall.
        vec4 ray = uInverseProjection * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
        vec3 dir = ray.xyz / ray.w;
        P = dir * ((uCenter.z - uBackdropDistance) / dir.z) - uCenter;
        q = P.xy / uHalfHeight;

        vec2 m = vec2(dot(P, uLightX), dot(P, uLightY)) / (2.0 * uRadius) + 0.5;
        vec2 firm = texture2D(uNearBlur, m).rg;
        vec2 soft = texture2D(uFarBlur, m).rg;
        // The farther the shadow caster is from the wall, the softer its shadow.
        float height = abs(dot(P, uToLight) + (0.5 - soft.g / max(soft.r, 0.001)) * 4.0 * uRadius);
        nearShadow = firm.r;
        farShadow = soft.r;
        nearShadow = mix(nearShadow, farShadow, smoothstep(120.0, 480.0, height));

        A = mix(uPreviousColors[0], uColors[0], uColorProgress);
        B = mix(uPreviousColors[1], uColors[1], uColorProgress);
        C = mix(uPreviousColors[2], uColors[2], uColorProgress);

        gl_FragColor = vec4(paint(), 1.0);
        #include <colorspace_fragment>
        // Breaks up the banding in the gradient.
        gl_FragColor.rgb += (hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + 71.7) - 1.0) * 0.009;
        gl_FragColor = vec4(gl_FragColor.rgb * uBackdrop, uBackdrop);
      }`,
  });

const TEXTURE_SIZE = 1024;
/** Draws the material's tile once, with mipmaps for when it is far away. */
function bakeTexture(gl: WebGLRenderer, r: Resources, glsl: string): WebGLRenderTarget {
  const target = new WebGLRenderTarget(TEXTURE_SIZE, TEXTURE_SIZE, {
    wrapS: RepeatWrapping,
    wrapT: RepeatWrapping,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
    depthBuffer: false,
    anisotropy: 4,
  });
  const material = new ShaderMaterial({
    blending: NoBlending,
    depthTest: false,
    vertexShader: FULLSCREEN_VERTEX_SHADER,
    fragmentShader: `varying vec2 vUv;\n${glsl}\nvoid main() { gl_FragColor = tile(vUv); }`,
  });
  r.quad.material = material;
  gl.setRenderTarget(target);
  gl.render(r.scene, r.quadCamera);
  gl.setRenderTarget(null);
  r.quad.material = r.blurMaterial;
  material.dispose();
  return target;
}

function renderBlur(
  gl: WebGLRenderer,
  r: Resources,
  from: WebGLRenderTarget,
  to: WebGLRenderTarget,
  step: number,
) {
  const { uMap, uStep } = r.blurMaterial.uniforms;
  for (const [source, destination, x, y] of [
    [from, r.scratch, step, 0],
    [r.scratch, to, 0, step],
  ] as const) {
    uMap!.value = source.texture;
    uStep!.value.set(x, y);
    gl.setRenderTarget(destination);
    gl.render(r.scene, r.quadCamera);
  }
}

interface Props extends BackdropOptions {
  points: Vector3Tuple[];
  lens: Lens;
  margin: Margin;
  /** Changes whenever the silhouette does. */
  version: string;
}

const prefersReducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Slack, in px, before reporting that the guitar went behind the interface. */
const TOLERANCE = 8;

export const Backdrop = memo(function Backdrop({
  painting,
  colors,
  strength = 1,
  shadow = 0.6,
  isPresent = true,
  onCoverChange,
  points,
  lens,
  margin,
  version,
}: Props) {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const invalidate = useThree((s) => s.invalidate);
  const get = useThree((s) => s.get);
  const gl = useThree((s) => s.gl);
  const r = useMemo(createResources, []);
  const u = useMemo(createUniforms, []);
  const material = useMemo(() => createPaintingMaterial(painting.glsl, u), [painting, u]);
  /** Start of the color change; -1 = on the next frame. */
  const colorChangeStart = useRef<number | null>(null);
  const previous = useRef<BackdropPainting | null>(null);
  const shadowRotation = useRef("");
  const wasCovering = useRef(false);
  /**
   * Time of the last presence, strength or shadow request, and whether the previous frame was
   * already moving.
   */
  const motion = useRef({ requestedAt: 0, isMoving: false });

  const { center, radius } = useMemo(() => {
    const extents = [0, 1, 2].map((i) => {
      const v = points.map((p) => p[i]!);
      return [Math.min(...v), Math.max(...v)] as const;
    });
    const middle = new Vector3(...(extents.map(([a, b]) => (a + b) / 2) as Vector3Tuple));
    return {
      center: middle,
      radius: Math.max(...points.map((p) => middle.distanceTo(new Vector3(...p)))) + 60,
    };
  }, [points]);
  const distance = useMemo(
    () => framePoints(points, { azimuth: 0, elevation: 0 }, lens).distance,
    [points, lens],
  );

  useEffect(() => {
    camera.layers.enable(BACKDROP_LAYER);
    return () => {
      camera.layers.disable(BACKDROP_LAYER);
      environmentUniforms.uBackdrop.value = 0;
    };
  }, [camera]);

  const [a, b, c] = colors;
  useEffect(() => {
    // A new color fades in evenly across the whole screen; a new backdrop appears at once.
    const shouldTransition = previous.current === painting && !prefersReducedMotion();
    previous.current = painting;
    environmentUniforms.uRimLight.value = painting.rimLight ?? 0;
    [a, b, c].forEach((color, i) => {
      u.uPreviousColors.value[i]!.copy(u.uColors.value[i]!);
      u.uColors.value[i]!.set(color);
    });
    u.uColorProgress.value = shouldTransition ? 0 : 1;
    colorChangeStart.current = shouldTransition ? -1 : null;
    invalidate();
  }, [u, painting, a, b, c, invalidate]);

  useEffect(() => {
    if (!painting.texture) return;
    const target = bakeTexture(gl, r, painting.texture);
    u.uTexture.value = target.texture;
    invalidate();
    return () => {
      u.uTexture.value = null;
      target.dispose();
    };
  }, [gl, r, u, painting, invalidate]);

  useEffect(() => {
    shadowRotation.current = "";
    invalidate();
  }, [version, points, painting, invalidate]);
  useLayoutEffect(() => {
    motion.current.requestedAt = performance.now();
  }, [strength, shadow, isPresent]);
  useEffect(invalidate, [strength, shadow, isPresent, distance, margin, invalidate]);

  useEffect(() => () => material.dispose(), [material]);
  useEffect(
    () => () => {
      for (const target of [r.raw, r.scratch, r.nearBlur, r.farBlur]) target.dispose();
      for (const m of [r.silhouette, r.blurMaterial, r.quad.geometry]) m.dispose();
    },
    [r],
  );

  /**
   * The guitar as seen from the light, blurred to two degrees. It depends only on the orbit:
   * zooming does not redo it.
   */
  const refreshShadow = (scene: Scene) => {
    const e = camera.matrixWorld.elements;
    let depth = 0;
    for (const [x, y, z] of points)
      depth = Math.max(
        depth,
        (center.x - x) * e[8]! + (center.y - y) * e[9]! + (center.z - z) * e[10]!,
      );
    u.uBackdropDistance.value = depth + BACKDROP_GAP;
    u.uRadius.value = radius;
    u.uToLight.value.set(...(painting.light ?? DEFAULT_LIGHT)).normalize();

    const { light } = r;
    const [halfWidth, lightRange] = [radius, 4 * radius];
    Object.assign(light, {
      left: -halfWidth,
      right: halfWidth,
      top: halfWidth,
      bottom: -halfWidth,
      near: 0,
      far: lightRange,
    });
    light.updateProjectionMatrix();
    light.position
      .copy(u.uToLight.value)
      .applyQuaternion(camera.quaternion)
      .multiplyScalar(2 * radius)
      .add(center);
    light.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    light.lookAt(center);
    light.updateMatrixWorld();
    const relativeRotation = camera.quaternion.clone().invert().multiply(light.quaternion);
    u.uLightX.value.set(1, 0, 0).applyQuaternion(relativeRotation);
    u.uLightY.value.set(0, 1, 0).applyQuaternion(relativeRotation);

    const contactShadow = scene.getObjectByName("contact-shadow");
    const { background, overrideMaterial } = scene;
    const shadowMapNeedsUpdate = gl.shadowMap.needsUpdate;
    gl.shadowMap.needsUpdate = false;
    if (contactShadow) contactShadow.visible = false;
    scene.background = null;
    scene.overrideMaterial = r.silhouette;
    gl.setRenderTarget(r.raw);
    gl.render(scene, light);
    scene.background = background;
    scene.overrideMaterial = overrideMaterial;
    if (contactShadow) contactShadow.visible = true;
    renderBlur(gl, r, r.raw, r.nearBlur, 0.9 / RESOLUTION);
    renderBlur(gl, r, r.nearBlur, r.farBlur, 2.4 / RESOLUTION);
    renderBlur(gl, r, r.farBlur, r.farBlur, 2.4 / RESOLUTION);
    gl.setRenderTarget(null);
    gl.shadowMap.needsUpdate = shadowMapNeedsUpdate;
    u.uNearBlur.value = r.nearBlur.texture;
    u.uFarBlur.value = r.farBlur.texture;
  };

  /** `halfHeight`: half the screen height with the whole guitar in view, in mm. */
  const followCamera = (width: number, height: number, halfHeight: number) => {
    camera.updateMatrixWorld();
    const e = camera.matrixWorld.elements;
    u.uViewAngles.value.set(Math.atan2(e[8]!, e[10]!), Math.asin(MathUtils.clamp(e[9]!, -1, 1)));
    u.uScreen.value.set(width, height);
    u.uInverseProjection.value = camera.projectionMatrixInverse;
    u.uCenter.value.copy(center).applyMatrix4(camera.matrixWorldInverse);
    u.uHalfHeight.value = halfHeight;
  };
  const halfFovTangent = () => Math.tan(MathUtils.degToRad(camera.fov) / 2);

  // For the exported image, the wall shows in full even after it has left the screen.
  const poseBackdrop = () => {
    const { scene } = get();
    const targets = [environmentUniforms.uBackdrop, u.uStrength, u.uShadow, u.uColorProgress];
    const before = targets.map((target) => target.value);
    [1, strength, shadow, 1].forEach((value, i) => (targets[i]!.value = value));
    followCamera(camera.aspect, 1, camera.position.distanceTo(center) * halfFovTangent());
    refreshShadow(scene);
    return () => {
      targets.forEach((target, i) => (target.value = before[i]!));
      const { size } = get();
      followCamera(size.width, size.height, distance * halfFovTangent());
      if (environmentUniforms.uBackdrop.value > 0) refreshShadow(scene);
      else shadowRotation.current = "";
    };
  };
  useEffect(() => {
    registry.poseBackdrop = poseBackdrop;
    return () => {
      registry.poseBackdrop = null;
    };
  });

  const covers = (width: number, height: number) => {
    const v = new Vector3();
    return points.some(([x, y, z]) => {
      v.set(x, y, z).applyMatrix4(camera.matrixWorldInverse);
      if (v.z > -camera.near) return true;
      v.applyMatrix4(camera.projectionMatrix);
      const px = ((v.x + 1) / 2) * width;
      const py = ((1 - v.y) / 2) * height;
      return (
        py > height - margin.base + TOLERANCE ||
        py < margin.top - TOLERANCE ||
        px > width - margin.right + TOLERANCE
      );
    });
  };

  // Declared after the camera: by the time this runs, the camera is already in place for this
  // frame.
  useFrame(({ scene, size }, delta) => {
    // Based on elapsed time, so that darkness arrives on time on slow devices too. The scene does
    // not draw while idle: on the first frame, what counts is the time since the request, not the
    // interval since the previous frame.
    const { requestedAt, isMoving } = motion.current;
    const elapsed = isMoving
      ? delta
      : Math.max(Math.min(delta, 1 / 30), (performance.now() - requestedAt) / 1000);
    const step = prefersReducedMotion() ? 1 : elapsed * (1000 / PRESENCE_DURATION);
    motion.current.isMoving = false;
    const approach = (target: { value: number }, to: number) => {
      if (target.value === to) return;
      motion.current.isMoving = true;
      target.value += MathUtils.clamp(to - target.value, -step, step);
      invalidate();
    };
    approach(environmentUniforms.uBackdrop, isPresent ? 1 : 0);
    if (environmentUniforms.uBackdrop.value === 0) return;
    approach(u.uStrength, strength);
    approach(u.uShadow, shadow);
    if (colorChangeStart.current !== null) {
      const isCovering = performance.now();
      if (colorChangeStart.current < 0) colorChangeStart.current = isCovering;
      const t = Math.min(1, (isCovering - colorChangeStart.current) / COLOR_DURATION);
      u.uColorProgress.value = t * t * (3 - 2 * t);
      if (t === 1) colorChangeStart.current = null;
      invalidate();
    }
    followCamera(size.width, size.height, distance * halfFovTangent());
    // On the way out the shadow freezes: those frames belong to the finale.
    if (!isPresent) return;

    const orbitState = camera.quaternion
      .toArray()
      .map((v) => v.toFixed(4))
      .join();
    if (orbitState !== shadowRotation.current) {
      shadowRotation.current = orbitState;
      refreshShadow(scene);
    }
    if (onCoverChange) {
      const isCovering = covers(size.width, size.height);
      if (isCovering !== wasCovering.current) onCoverChange(isCovering);
      wasCovering.current = isCovering;
    }
  });

  return (
    <mesh
      geometry={r.quad.geometry}
      material={material}
      layers={BACKDROP_LAYER}
      renderOrder={-10}
      frustumCulled={false}
      raycast={() => null}
    />
  );
});
