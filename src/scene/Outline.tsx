import { useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import {
  Color,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type Group,
  type Material,
  type Object3D,
  type Texture,
} from "three";
import type { PartGroup } from "../design/types";
import { BACKGROUND_COLORS, environmentUniforms } from "./environment";
import type { PrintedMaterial } from "./materials";
import { registry } from "./registry";

/** Only the outline; the exported image turns this layer off. */
export const OUTLINE_LAYER = 2;
/** Everything the person can pick; this is what goes into the mask. */
const MASK_LAYER = 3;
const PULSE_DURATION = 600;
/** Mask pixels: beyond this the gain is invisible and the memory adds up. */
const MAX_MASK_PIXELS = 2_000_000;

const FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uMask;
/** One CSS px in mask coordinates. */
uniform vec2 uPx;
uniform float uPulse;
/** Whether there is a focus and whether there is a preview: what is absent is not computed. */
uniform vec2 uHasTarget;
/** 1 = light part, with the dark tone against it; 0 = the opposite. x = focus; y = preview. */
uniform vec2 uLightness;
uniform float uDark;
uniform vec3 uVeilLight;
uniform vec3 uVeilDark;
varying vec2 vUv;

/** How much of the ring of radius r touches the part (x = focus; y = preview). */
vec2 ring(float r) {
  vec2 touch = vec2(0.0);
  vec2 gap = vec2(0.0);
  for (int i = 0; i < 12; i++) {
    float a = (float(i) + 0.5) * 0.2617994;
    vec2 offset = vec2(cos(a), sin(a)) * r * uPx;
    vec2 ahead = texture2D(uMask, vUv + offset).rg;
    vec2 behind = texture2D(uMask, vUv - offset).rg;
    touch = max(touch, max(ahead, behind));
    gap = max(gap, min(ahead, behind));
  }
  // Part on both sides: it is a seam or the gap between letters, not the edge.
  return touch * (1.0 - gap);
}

void main() {
  vec3 here = texture2D(uMask, vUv).rgb;
  // The preview is thinner and fainter; the pulse widens the focus outline.
  float width = 1.0 + 1.2 * uPulse;
  float outsideFocus = 1.0 - here.r;
  // x = band against the part; y = the whole outline. Outside only: the part keeps its color.
  vec2 focus = vec2(0.0);
  vec2 preview = vec2(0.0);
  if (uHasTarget.x > 0.5) {
    focus.x = ring(2.4 * width).x;
    focus.y = max(ring(5.2 * width).x, focus.x);
    focus *= outsideFocus;
  }
  if (uHasTarget.y > 0.5) {
    preview.x = ring(1.6).y;
    preview.y = max(ring(3.2).y, preview.x);
    preview *= 0.95 * (1.0 - here.g) * outsideFocus;
  }
  bool isFocus = focus.y >= preview.y;
  vec2 line = isFocus ? focus : preview;
  float inner = line.y > 0.0 ? clamp(line.x / line.y, 0.0, 1.0) : 0.0;
  float white = abs(inner - (isFocus ? uLightness.x : uLightness.y));
  vec3 color = mix(vec3(0.008, 0.009, 0.012), vec3(1.0), white);

  // During the pulse, the other parts recede towards the background color. Only then: if dimmed all
  // the time, the same color would look different on each part and the combination could not be
  // judged.
  float veil = here.b * outsideFocus * uPulse * 0.4;
  float a = line.y + veil * (1.0 - line.y);
  if (a < 0.003) discard;
  gl_FragColor = vec4(mix(mix(uVeilLight, uVeilDark, uDark), color, line.y / a), a);
  #include <colorspace_fragment>
}`;

function createResources() {
  const target = new WebGLRenderTarget(1, 1, { samples: 4, minFilter: LinearFilter });
  const material = new ShaderMaterial({
    uniforms: {
      ...environmentUniforms,
      uMask: { value: target.texture },
      uPx: { value: new Vector2() },
      uPulse: { value: 0 },
      uHasTarget: { value: new Vector2() },
      uLightness: { value: new Vector2() },
      uVeilLight: { value: new Color(BACKGROUND_COLORS.light) },
      uVeilDark: { value: new Color(BACKGROUND_COLORS.dark) },
    },
    vertexShader:
      "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  // Red = focus; green = preview; blue = any part.
  const createMaskMaterial = (focus: number, preview: number, text = false) => {
    const m = new MeshBasicMaterial({ color: new Color(focus, preview, 1), toneMapped: false });
    if (text) {
      Object.assign(m, { alphaTest: 0.5, depthWrite: false, polygonOffset: true });
      Object.assign(m, { polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
    }
    return m;
  };
  const paints = {
    none: createMaskMaterial(0, 0),
    focus: createMaskMaterial(1, 0),
    preview: createMaskMaterial(0, 1),
  };
  const textMaterials = {
    focus: createMaskMaterial(1, 0, true),
    preview: createMaskMaterial(0, 1, true),
  };
  return { target, material, paints, textMaterials, plane: new PlaneGeometry(2, 2) };
}

/** 0 at the start and at the end, with a fast rise and a gentle return. */
const pulseCurve = (t: number) =>
  t < 0.25 ? Math.sin((t / 0.25) * (Math.PI / 2)) : (1 - (t - 0.25) / 0.75) ** 2;

/** 1 for light or lit plastic, 0 for dark. */
function getLightness({ color, emissive }: PrintedMaterial): number {
  const light = Math.max(emissive.r, emissive.g, emissive.b);
  return light > 0 || color.r * 0.21 + color.g * 0.72 + color.b * 0.07 > 0.18 ? 1 : 0;
}

interface Props {
  guitar: RefObject<Group | null>;
  focus: PartGroup | null;
  /** Changes on every click on a part: the pulse repeats even when the focus is the same. */
  request: number;
}

/**
 * Two-tone outline around the focused part and, more discreetly, the hovered one. On every frame
 * drawn, the parts are painted into a mask with the same camera, and a full-screen plane traces the
 * edge of what is visible. With no focus or preview, it costs nothing.
 */
export function Outline({ guitar, focus, request }: Props) {
  const invalidate = useThree((s) => s.invalidate);
  const r = useMemo(createResources, []);
  const plane = useRef<Mesh>(null);
  const preview = useRef<PartGroup | null>(null);
  /** Start of the pulse: -1 = on the next frame; null = idle. */
  const pulseStart = useRef<number | null>(null);

  const highlight = useCallback(
    (group: PartGroup | null) => {
      if (preview.current === group) return;
      preview.current = group;
      invalidate();
    },
    [invalidate],
  );
  useEffect(() => {
    registry.highlight = highlight;
    return () => {
      registry.highlight = null;
    };
  }, [highlight]);

  const hasMounted = useRef(false);
  useLayoutEffect(() => {
    const prefersReducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    pulseStart.current = focus && hasMounted.current && !prefersReducedMotion ? -1 : null;
    hasMounted.current = true;
    invalidate();
  }, [focus, request, invalidate]);

  useEffect(
    () => () => {
      for (const m of [r.target, r.material, r.plane]) m.dispose();
      for (const m of [...Object.values(r.paints), ...Object.values(r.textMaterials)]) m.dispose();
    },
    [r],
  );

  // Declared after the camera: by the time this runs, the camera is already in place for this
  // frame.
  useFrame(({ gl, scene, camera, size }) => {
    if (!plane.current || !guitar.current) return;
    const hovered = preview.current === focus ? null : preview.current;
    plane.current.visible = Boolean(focus || hovered);
    if (!plane.current.visible) return;

    let strength = 0;
    if (pulseStart.current !== null) {
      const now = performance.now();
      if (pulseStart.current < 0) pulseStart.current = now;
      const t = (now - pulseStart.current) / PULSE_DURATION;
      if (t < 1) strength = pulseCurve(t);
      else pulseStart.current = null;
      invalidate();
    }
    r.material.uniforms.uPulse!.value = strength;
    r.material.uniforms.uHasTarget!.value.set(focus ? 1 : 0, hovered ? 1 : 0);
    r.material.uniforms.uPx!.value.set(1 / size.width, 1 / size.height);

    const { width, height } = gl.domElement;
    const scale = Math.min(1, Math.sqrt(MAX_MASK_PIXELS / (width * height)));
    r.target.setSize(Math.ceil(width * scale), Math.ceil(height * scale));

    const lightness = r.material.uniforms.uLightness!.value as Vector2;
    const swappedMaterials: [Mesh, Material | Material[]][] = [];
    const hiddenMeshes: Object3D[] = [];
    guitar.current.traverse((o) => {
      const group = o.userData.group as PartGroup | undefined;
      if (!group) return;
      const mesh = o as Mesh;
      const role = group === focus ? "focus" : group === hovered ? "preview" : "none";
      const text = (mesh.material as Material).userData.uniforms?.uText?.value as
        | Texture
        | undefined;
      // Out of focus, the name does not cut into the neck.
      if (text && role === "none") {
        mesh.visible = false;
        hiddenMeshes.push(mesh);
        return;
      }
      if (role === "focus") lightness.x = getLightness(mesh.material as PrintedMaterial);
      if (role === "preview") lightness.y = getLightness(mesh.material as PrintedMaterial);
      swappedMaterials.push([mesh, mesh.material]);
      mesh.layers.enable(MASK_LAYER);
      if (text && role !== "none") {
        const m = r.textMaterials[role];
        if (m.alphaMap !== text) Object.assign(m, { alphaMap: text, needsUpdate: true });
        mesh.material = m;
      } else mesh.material = r.paints[role];
    });

    const { background } = scene;
    const layerMask = camera.layers.mask;
    const shadowMapNeedsUpdate = gl.shadowMap.needsUpdate;
    gl.shadowMap.needsUpdate = false;
    scene.background = null;
    camera.layers.set(MASK_LAYER);
    gl.setRenderTarget(r.target);
    gl.render(scene, camera);
    gl.setRenderTarget(null);
    camera.layers.mask = layerMask;
    scene.background = background;
    gl.shadowMap.needsUpdate = shadowMapNeedsUpdate;
    for (const [mesh, material] of swappedMaterials) mesh.material = material;
    for (const o of hiddenMeshes) o.visible = true;
  });

  return (
    <mesh
      ref={plane}
      geometry={r.plane}
      material={r.material}
      layers={OUTLINE_LAYER}
      renderOrder={10}
      frustumCulled={false}
      visible={false}
      raycast={() => null}
    />
  );
}
