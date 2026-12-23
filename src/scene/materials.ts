import {
  Color,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector2,
  Vector4,
  type IUniform,
  type Texture,
} from "three";
import type { Finish, Appearance } from "../design/types";
import { environmentUniforms, stageUniforms, showUniforms } from "./environment";
import type { MaterialKey } from "./loader";
import { TILE_SIZE_MM, createGrainTexture } from "./grain";

/**
 * 3D-printed plastic. The geometry arrives in mm of the assembled guitar, so `position` serves as
 * the coordinate for both textures:
 * - 0.2 mm layer lines along `aAxis`;
 * - grain on the faces turned towards `aBed`.
 * Each detail fades out once it is smaller than a pixel, and what was lost becomes roughness.
 */
const VERTEX_DECLARATIONS = /* glsl */ `
attribute vec4 aAxis;
attribute vec4 aBed;
varying vec3 vAssembled;
varying vec3 vAssembledNormal;
flat varying vec3 vAxis;
flat varying vec3 vBed;
/** 1 = vertex that touched the print bed. */
varying float vOnBedPlane;
/** From the center of the guitar to here, in the viewer's axes; half a guitar = 1. */
varying vec3 vStagePosition;
/** The same, from the upper body, where the key light is aimed. */
varying vec2 vPoolPosition;
uniform vec4 uGuitarCenter;
#ifdef HAS_TEXT
  attribute vec2 aTextUv;
  varying vec2 vTextUv;
#endif
`;

const VERTEX_SHADER = /* glsl */ `
vAssembled = position;
vAssembledNormal = normal;
vAxis = aAxis.xyz;
vBed = aBed.xyz;
vOnBedPlane = aBed.w;
vStagePosition = (modelViewMatrix * vec4(position - uGuitarCenter.xyz, 0.0)).xyz / uGuitarCenter.w;
vPoolPosition = vStagePosition.xy + (modelViewMatrix * vec4(0.0, 0.34, 0.0, 0.0)).xy - vec2(-0.05, 0.13);
#ifdef HAS_TEXT
  vTextUv = aTextUv;
#endif
`;

const FRAGMENT_DECLARATIONS = /* glsl */ `
uniform mat3 normalMatrix;
uniform sampler2D uGrainMap;
uniform float uRelief;
/** x = grain strength; y = how much finer it is than the body's. */
uniform vec2 uGrainParams;
/** Brushed, domed look of translucent plastic when unlit. */
uniform float uBrushed;
uniform vec3 uBaseLight;
uniform float uTranslucent;
uniform float uOpacity;
uniform float uInterior;
/** Center and half size of the part, in the front plane. */
uniform vec4 uBounds;
uniform float uDark;
uniform float uBackdrop;
uniform float uRimLight;
uniform float uShow;
uniform float uMainLight;
uniform vec3 uRimSweep;
uniform float uLit;
uniform float uGlow;
uniform float uStage;
uniform float uSpotlights[6];
varying vec3 vStagePosition;
varying vec2 vPoolPosition;
varying vec3 vAssembled;
varying vec3 vAssembledNormal;
flat varying vec3 vAxis;
flat varying vec3 vBed;
/** 1 = vertex that touched the print bed. */
varying float vOnBedPlane;
#ifdef HAS_TEXT
  uniform sampler2D uText;
  varying vec2 vTextUv;
#endif

float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }

/** Slope of a smooth one-dimensional noise. */
float noiseSlope(float x) {
  float i = floor(x);
  float f = x - i;
  return (hash(i + 1.0) - hash(i)) * 6.0 * f * (1.0 - f);
}

/** 1 = well-sampled detail; 0 = smaller than a pixel. */
float sharpness(float periodsPerPixel) { return 1.0 - smoothstep(0.22, 0.55, periodsPerPixel); }
`;

const COLOR = /* glsl */ `
#include <color_fragment>
#ifdef HAS_TEXT
  float coverage = texture2D(uText, vTextUv).r;
  float edge = max(fwidth(coverage), 0.02);
  diffuseColor.a *= smoothstep(0.5 - edge, 0.5 + edge, coverage);
  if (diffuseColor.a < 0.004) discard;
#endif

vec3 assembledNormal = normalize(vAssembledNormal);
// It is dark inside the neck: it only shows through the gaps around the frets.
float inside = 1.0 - smoothstep(uBounds.z - 4.0, uBounds.z - 3.0, abs(vAssembled.x - uBounds.x));
diffuseColor.rgb *= 1.0 - uInterior * inside * 0.9 * max(
  smoothstep(0.2, 0.7, assembledNormal.z),
  smoothstep(1.0, 5.0, -assembledNormal.x * vAssembled.x)
);
vec3 axis = normalize(vAxis);
vec3 px = dFdx(vAssembled);
vec3 py = dFdy(vAssembled);
vec3 relief = vec3(0.0);
float lostDetail = 0.0;

float hasBed = step(0.5, dot(vBed, vBed));
float onBed = hasBed * smoothstep(0.6, 0.95, vOnBedPlane) * smoothstep(0.93, 0.99, dot(assembledNormal, vBed));

// Grain left by the print bed.
vec3 bed = hasBed > 0.5 ? normalize(vBed) : vec3(0.0, 0.0, 1.0);
vec3 t1 = normalize(cross(abs(bed.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), bed));
vec3 t2 = cross(bed, t1);
vec4 grain = texture2D(uGrainMap, vec2(dot(vAssembled, t1), dot(vAssembled, t2)) * uGrainParams.y / ${TILE_SIZE_MM.toFixed(1)});
vec2 grainSlope = grain.rg * 2.0 - 1.0;
relief += (t1 * grainSlope.x + t2 * grainSlope.y) * 0.6 * uGrainParams.x * onBed;
lostDetail += max(grain.b - dot(grainSlope, grainSlope), 0.0) * 0.3 * uGrainParams.x * uGrainParams.x * onBed;
diffuseColor.rgb *= 1.0 + (grain.a - 0.56) * 0.16 * uGrainParams.x * onBed;

// Layer lines: rounded beads, with small variations between layers.
float mm = length(vec2(dot(px, axis), dot(py, axis)));
float height = dot(vAssembled, axis);
float layer = height / 0.2;
float bead = fract(layer) * 2.0 - 1.0;
float layerSharpness = sharpness(mm / 0.2);
float offBed = 1.0 - onBed;
float ripples = -bead * (0.75 + 0.5 * hash(floor(layer))) * 0.34 * layerSharpness;
ripples += noiseSlope(height / 0.62) * 0.18 * sharpness(mm / 0.62);
ripples += noiseSlope(height / 2.3 + 31.0) * 0.045 * sharpness(mm / 2.3);
relief += axis * ripples * offBed;
lostDetail += 0.035 * (1.0 - layerSharpness) * offBed;

// Top face, the last layer: nozzle passes at 45 degrees.
float topFace = offBed * smoothstep(0.96, 0.995, abs(dot(assembledNormal, axis)));
vec3 e1 = normalize(cross(abs(axis.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), axis));
vec3 pass = normalize(e1 + cross(axis, e1));
float passMm = length(vec2(dot(px, pass), dot(py, pass)));
relief -= pass * (fract(dot(vAssembled, pass) / 0.45) * 2.0 - 1.0) * 0.12 * topFace
  * sharpness(passMm / 0.45);

relief *= uRelief;
// Hair-thin layer scratches, like brushed metal. Doming gathers the reflection at the top.
float scratch = hash(floor(height / 0.11)) * 0.6 + hash(floor(height / 0.37) + 57.0) * 0.4 - 0.5;
scratch *= sharpness(mm / 0.37) * uBrushed;
vec2 onPart = clamp((vAssembled.xy - uBounds.xy) / uBounds.zw, -1.0, 1.0);
relief -= vec3(onPart * vec2(0.34, 0.2), 0.0) * uBrushed;
relief += axis * scratch * 0.16;
diffuseColor.rgb *= 1.0 + scratch * 0.3;
lostDetail *= uRelief * uRelief;
`;

const ROUGHNESS = /* glsl */ `
#include <roughnessmap_fragment>
roughnessFactor = sqrt(min(roughnessFactor * roughnessFactor + lostDetail, 1.0));
`;

const NORMAL = /* glsl */ `
#include <normal_fragment_maps>
normal = normalize(normal - normalMatrix * (relief - assembledNormal * dot(relief, assembledNormal)));
`;

/**
 * Matte plastic with relief does not turn into a mirror at grazing angles: without this, the sides
 * look washed out.
 */
const GRAZING = /* glsl */ `
#include <lights_physical_fragment>
material.specularF90 = 0.25;
`;

const EMISSIVE = /* glsl */ `
#include <emissivemap_fragment>
{
  vec2 local = (vAssembled.xy - uBounds.xy) / uBounds.zw;
  vec3 light = mix(uBaseLight, emissive, smoothstep(-0.8, 0.8, local.y));
  // Diffuser with the LED behind it: bright core, saturated edge, darker walls.
  float core = 1.0 - smoothstep(0.0, 1.05, length(local * vec2(1.0, 0.9)));
  float facing = saturate(dot(nonPerturbedNormal, normalize(vViewPosition)));
  diffuseColor.a *= mix(1.0, mix(0.8, 1.0, smoothstep(0.05, 0.4, facing)) * uOpacity, uTranslucent);
  float lit = step(0.01, max(light.r, max(light.g, light.b)));
  totalEmissiveRadiance = lit * mix(light, pow(light, vec3(0.6)), 0.8 * core) * (0.6 + 0.35 * facing + 0.25 * core)
    * (1.0 + 0.15 * uDark);
}
`;

/**
 * The guitar on stage. It is the studio light, metered: full on the upper body, where the key light
 * is aimed, and lower at the foot, at the tip and on whatever faces the floor, without ever killing
 * the color the person chose. On top of that, the spotlights visible behind gently light the edges
 * turned towards them, and a broad sheen runs along the plastic as the camera moves. All in neutral
 * white: the color of the beams belongs to the background only. Positions are in the viewer's axes,
 * like those of the stage, in half guitars.
 */
const STAGE = /* glsl */ `
vec3 stageLight = vec3(0.0);
if (uStage > 0.0) {
  vec3 n = normalize(mix(nonPerturbedNormal, normal, 0.7));
  vec3 v = normalize(vViewPosition);
  float opaque = 1.0 - step(0.01, max(emissive.r, max(emissive.g, emissive.b)));
  // Matte plastic: unlit translucent already reflects like metal, and gets almost no sheen.
  float matte = opaque * (1.0 - 0.75 * uTranslucent);
  vec3 paint = diffuseColor.rgb;

  // The front is a flat plate: its volume comes from the light falling off from pool to ends.
  float pool = exp(-dot(vPoolPosition, vPoolPosition) * 2.6);
  float keyFacing = saturate(dot(n, normalize(vec3(-0.62, 0.95, 1.15) - vStagePosition)));
  float dose = (0.52 + 0.62 * pool) * mix(0.80, 1.0, smoothstep(0.0, 0.7, keyFacing));
  outgoingLight = (outgoingLight - totalEmissiveRadiance) * mix(1.0, dose, uStage) + totalEmissiveRadiance;

  vec3 b = normalize(normalize(vec3(-0.25, 0.75, 1.5) - vStagePosition) + v);
  outgoingLight += uStage * matte * 0.045 * pow(saturate(dot(n, b)), 40.0);

  // Backlights, in the same order as the beams.
  #define BACKLIGHT(I, POS, F) { vec3 l = POS - vStagePosition; float d2 = dot(l, l); l *= inversesqrt(d2); \
    float nl = saturate(dot(n, l) + 0.06); float sheen = pow(saturate(dot(n, normalize(l + v))), 10.0); \
    stageLight += uSpotlights[I] * F / (0.5 + d2) * (nl * (0.04 + 0.45 * paint) + sheen * 0.10 * smoothstep(0.02, 0.3, nl)); }
  BACKLIGHT(0, vec3(-0.20, 0.95, -0.25), 1.5)
  BACKLIGHT(1, vec3(0.45, 0.95, -0.15), 0.6)
  BACKLIGHT(2, vec3(-0.95, 0.80, -0.20), 1.5)
  BACKLIGHT(3, vec3(-0.50, 0.95, -0.10), 0.6)
  BACKLIGHT(4, vec3(0.85, 0.85, -0.20), 1.3)
  BACKLIGHT(5, vec3(1.25, 0.70, -0.10), 0.9)
  stageLight *= uStage * matte;
  outgoingLight += stageLight;
}`;

/**
 * Rim light: a cold backlight that only catches faces seen edge-on, stronger at the top. The front
 * faces, where the color is judged, get none.
 */
const RIM_LIGHT = /* glsl */ `
{
  float grazing = 1.0 - saturate(dot(nonPerturbedNormal, normalize(vViewPosition)));
  float fromAbove = 0.75 + 0.25 * nonPerturbedNormal.y;
  // Full strength on dark plastic only: on colors, it would wash out the sides. The front and back
  // planes are left out at any angle; the chamfers are in.
  float chamfer = 1.0 - smoothstep(0.9, 0.985, abs(assembledNormal.z));
  outgoingLight += uDark * vec3(0.4, 0.425, 0.475) * smoothstep(0.08, 0.85, grazing) * fromAbove * chamfer
    * mix(1.0, 0.35, smoothstep(0.02, 0.12, dot(diffuseColor.rgb, vec3(0.21, 0.72, 0.07))));
  // Nearly black backdrop: a neutral lamp behind, at the upper left, lights that side's edges.
  float fromSide = smoothstep(0.1, 0.8, dot(nonPerturbedNormal.xy, vec2(-0.7, 0.714)));
  outgoingLight += uRimLight * uBackdrop * vec3(0.92, 0.95, 1.0) * fromSide * smoothstep(0.5, 0.95, grazing) * chamfer;
}
${STAGE}
if (uShow > 0.5) {
  // Finale. behind > 0: the rim light has already passed here.
  float behind = uRimSweep.x - vAssembled.y;
  float head = exp(-pow(behind / (behind > 0.0 ? 120.0 : 34.0), 2.0)) * uRimSweep.y;
  float passed = smoothstep(-30.0, 60.0, behind) * uRimSweep.z;
  float grazing = 1.0 - saturate(dot(nonPerturbedNormal, normalize(vViewPosition)));
  float rimEdge = smoothstep(0.1, 0.75, grazing) * (0.7 + 0.3 * nonPerturbedNormal.y);
  float opaque = 1.0 - step(0.01, max(emissive.r, max(emissive.g, emissive.b)));
  float glow = uGlow * opaque;
  // White on dark frets only: over a color, it would wash it out.
  float white = mix(0.62, 0.04, smoothstep(0.02, 0.25, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b))));
  vec3 studioLight = outgoingLight - totalEmissiveRadiance - stageLight;
  outgoingLight = studioLight * (uMainLight + 0.07 * head + 1.05 * glow)
    + totalEmissiveRadiance * uLit + stageLight
    + 0.95 * (rimEdge * (0.95 * head + 0.6 * passed) + white * glow * (1.0 - grazing));
}
#include <opaque_fragment>
`;

let grainTexture: Texture | undefined;

export interface PrintedMaterial extends MeshStandardMaterial {
  userData: { uniforms: Record<string, IUniform> };
}

const OFF_METALNESS = 0.8;

interface MaterialOptions {
  translucent?: boolean;
  text?: Texture;
}

export function createPrintedMaterial({
  translucent,
  text,
}: MaterialOptions = {}): PrintedMaterial {
  grainTexture ??= createGrainTexture();
  const uniforms: Record<string, IUniform> = {
    uGrainMap: { value: grainTexture },
    uRelief: { value: translucent ? 0.3 : 1 },
    uGrainParams: { value: new Vector2(1, 1) },
    uBrushed: { value: translucent ? 1 : 0 },
    uOpacity: { value: 0.97 },
    uTranslucent: { value: translucent ? 1 : 0 },
    uInterior: { value: 0 },
    uBaseLight: { value: new Color(0) },
    ...environmentUniforms,
    ...showUniforms,
    ...stageUniforms,
    uLit: { value: 1 },
    uGlow: { value: 0 },
    uBounds: { value: new Vector4(0, 0, 1, 1) },
  };
  const material = new MeshStandardMaterial({
    roughness: translucent ? 0.36 : 0.56,
    // Unlit, translucent filament looks like brushed metal.
    metalness: translucent ? OFF_METALNESS : 0,
    transparent: Boolean(translucent || text),
  });
  if (text) {
    uniforms.uText = { value: text };
    material.defines = { ...material.defines, HAS_TEXT: "" };
    material.depthWrite = false;
    material.polygonOffset = true;
    material.polygonOffsetFactor = -1;
    material.polygonOffsetUnits = -4;
  }
  material.userData.uniforms = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${VERTEX_DECLARATIONS}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERTEX_SHADER}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FRAGMENT_DECLARATIONS}`)
      .replace("#include <color_fragment>", COLOR)
      .replace("#include <roughnessmap_fragment>", ROUGHNESS)
      .replace("#include <normal_fragment_maps>", NORMAL)
      .replace("#include <emissivemap_fragment>", EMISSIVE)
      .replace("#include <lights_physical_fragment>", GRAZING)
      .replace("#include <opaque_fragment>", RIM_LIGHT);
  };
  // Same code for all: the materials share a single program per type.
  material.customProgramCacheKey = () => "printed";
  return material as PrintedMaterial;
}

/**
 * Writes only the depth of the translucent parts before their color. Without this, a part's inner
 * walls show on top of each other depending on triangle order.
 */
export const depthMaterial = new MeshBasicMaterial({ colorWrite: false, transparent: true });

/**
 * Light color with its strongest channel at maximum: an LED does not emit dark colors. The curve
 * lifts the middle channel, so that orange and blue look as luminous as green and yellow; the
 * weakest one is cut, or the color would wash out.
 */
export function toLightColor(hex: string): Color {
  const color = new Color(hex);
  const max = Math.max(color.r, color.g, color.b, 0.001);
  const [r, g, b] = [color.r, color.g, color.b].map((c) => (c / max) ** 0.65) as [
    number,
    number,
    number,
  ];
  const cut = Math.min(r, g, b) * 0.8;
  return color.setRGB(r - cut, g - cut, b - cut);
}

/** Strum bar gradient: purple on the fret side, blue on the joystick side. */
const STRUM_BAR_LIGHT = { base: new Color("#7a12e8"), tip: new Color("#0aa0ff") };

/** Light color at each end of the part. */
export function getLightColors(key: MaterialKey, light: string): { base: Color; tip: Color } {
  if (key === "strumBar") return STRUM_BAR_LIGHT;
  const color = toLightColor(light);
  return { base: color, tip: color };
}

export function getFinish(appearance: Appearance, key: MaterialKey): Finish {
  if (key.startsWith("fret-")) return appearance.frets[Number(key.slice(5)) as 0 | 1 | 2 | 3 | 4];
  return appearance.groups[key as keyof Appearance["groups"]];
}

const BLACK = new Color(0);
const SILVER = new Color(1.4, 1.34, 1.24);

/**
 * Small parts come off the bed almost smooth: bezels have fine, shallow grain, and
 * the name's is subtle. Body, neck and headstock keep the full grain.
 */
const GRAIN_BY_PART: Partial<Record<MaterialKey, [strength: number, fineness: number]>> = {
  joystickBezel: [0.45, 1.8],
  buttonBezel: [0.45, 1.8],
  strumBarBezel: [0.18, 1.7],
  whammyBezel: [0.18, 1.7],
  controls: [0.5, 1.4],
  tuners: [0.3, 1.5],
  engravedName: [0.4, 1.2],
};

/** Only changes uniforms: recompiles and recreates nothing. */
export function paintMaterial(
  material: PrintedMaterial,
  key: MaterialKey,
  { hex, light, translucent }: Finish,
): void {
  const base = material.userData.uniforms.uBaseLight!.value as Color;
  material.userData.uniforms.uGrainParams!.value.set(...(GRAIN_BY_PART[key] ?? [1, 1]));
  material.color.set(hex);
  if (translucent) {
    material.metalness = light ? 0 : OFF_METALNESS;
    material.userData.uniforms.uBrushed!.value = light ? 0 : 1;
    // The strum bar is thinner than the frets and lets the background show through.
    material.userData.uniforms.uOpacity!.value = key === "strumBar" && !light ? 0.88 : 0.97;
  }
  if (light) {
    const colors = getLightColors(key, light);
    base.copy(colors.base);
    material.emissive.copy(colors.tip);
    // When lit, the milky plastic is dominated by the light inside.
    material.color.lerp(colors.tip, 0.8).multiplyScalar(0.2);
  } else {
    // The metallic reflection darkens the part; this restores the silver, slightly warm.
    if (translucent) material.color.multiply(SILVER);
    base.copy(BLACK);
    material.emissive.copy(BLACK);
  }
}
