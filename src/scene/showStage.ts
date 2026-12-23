import type { StageLight } from "./stageTimeline";
import { SPOTLIGHT_COUNT } from "./stageTimeline";

/**
 * The stage behind the guitar: smoke and spotlights, in a full-screen shader. It has its own
 * canvas, at half resolution: the browser upscales it for free, and the guitar's scene knows
 * nothing about it.
 */
type CenteredRect = readonly [x: number, y: number, halfWidth: number, halfHeight: number];
export interface StageFraming {
  /**
   * Center of the guitar and its ends, in stage coordinates: y from -1 to 1, x on the same scale.
   */
  center: readonly [number, number];
  foot: readonly [number, number];
  tip: readonly [number, number];
  /** Center and half width of the free space: the spotlights spread across it. */
  area: readonly [number, number];
  /**
   * Center and half size of the name and of the back button: the light holds back there, to keep
   * them readable.
   */
  calmZones: readonly [CenteredRect, CenteredRect];
}
export interface StageColors {
  /** Light in the guitar's color. */
  color: string;
  /** Light in the color of the details. */
  accentColor: string;
  /** A dark guitar needs lighter smoke behind it. */
  isDark: boolean;
  /**
   * Strength of the spotlights: with the LEDs lit, the stage dims so that the light of the frets
   * shows.
   */
  strength: number;
}

export interface ShowStage {
  resize: (width: number, height: number) => void;
  applyLook: (colors: StageColors, framing: StageFraming) => void;
  /** `time` of the smoke, in seconds. */
  draw: (light: StageLight, time: number) => void;
  /** Opacity of the wisps of smoke, in a square with side `WISPS_SIZE`. */
  wisps: Uint8ClampedArray;
  dispose: () => void;
}
export const WISPS_SIZE = 192;

const VERTEX_SHADER = `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

/** Seamlessly tiling smoke, drawn once: R = volumes, G = wisps, B = broad volumes. */
const SMOKE = /* glsl */ `
vec2 hash2(vec2 p) {
  vec3 a = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  a += dot(a, a.yzx + 33.33);
  return fract((a.xx + a.yz) * a.zy) * 2.0 - 1.0;
}
float gradientNoise(vec2 p, float n, float s) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define G(o) dot(hash2(mod(i + o, n) + s), f - o)
  return mix(mix(G(vec2(0, 0)), G(vec2(1, 0)), u.x), mix(G(vec2(0, 1)), G(vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p, float n, float s) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 6; i++) { v += a * gradientNoise(p * n, n, s); n *= 2.0; a *= 0.5; s += 17.0; }
  return v;
}
float ridges(vec2 p, float n, float s) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * (1.0 - 2.2 * abs(gradientNoise(p * n, n, s))); n *= 2.0; a *= 0.52; s += 11.0; }
  return v;
}
vec4 tile(vec2 p) {
  vec2 a = vec2(fbm(p, 3.0, 3.0), fbm(p, 3.0, 47.0));
  vec2 b = vec2(fbm(p + a * 0.34, 4.0, 91.0), fbm(p + a * 0.34, 4.0, 131.0));
  float volumes = fbm(p + b * 0.30, 4.0, 211.0);
  float wisps = ridges(p + b * 0.36, 4.0, 307.0);
  float broad = fbm(p + a * 0.18, 2.0, 401.0);
  return vec4(clamp(0.5 + volumes * 1.25, 0.0, 1.0), clamp(wisps * 0.95 - 0.02, 0.0, 1.0), clamp(0.5 + broad * 1.3, 0.0, 1.0), 1.0);
}`;
const BAKE_FRAGMENT = `#version 300 es
precision highp float;
uniform float uSize;
out vec4 outColor;
${SMOKE}
void main() { outColor = tile(gl_FragCoord.xy / uSize); }`;

/** What the stage spotlights have in common, in the finale and in the editing background. */
const SPOTLIGHT = /* glsl */ `
/** Soft-edged beam: strong near the lamp, then ever wider and fainter. */
float beam(vec2 p, vec2 source, float angle, float spread, float reach) {
  vec2 v = p - source;
  vec2 d = vec2(sin(angle), -cos(angle));
  float along = dot(v, d);
  float width = 0.022 + max(along, 0.0) * spread;
  float x = (v.x * d.y - v.y * d.x) / width;
  float profile = 0.78 * exp(-x * x * 1.5) + 0.22 * exp(-abs(x) * 1.1);
  float k = max(along, 0.0) / reach;
  return profile * smoothstep(-0.03, 0.05, along) / (1.0 + 2.2 * k + 3.0 * k * k);
}
/** The lamp and the smoke it saturates around it. */
float lamp(vec2 p, vec2 source, float radius) {
  vec2 v = (p - source) / radius;
  float d = dot(v, v);
  return 1.25 * exp(-d * 2.1) + 0.20 / (1.0 + d * 0.9) * exp(-d * 0.02);
}
`;

const COMMON = `#version 300 es
precision highp float;
uniform sampler2D uSmoke;
uniform vec2 uScreen;
uniform float uTime, uHaze, uLitFrets, uSmokeClearing, uDarkGuitar;
uniform float uSpotlights[${SPOTLIGHT_COUNT}];
uniform vec2 uRimSweep, uCenter, uFoot, uTip;
uniform vec2 uArea;
uniform vec4 uCalmZones[2];
uniform vec3 uColor, uAccentColor;
out vec4 outColor;
const vec3 WARM_WHITE = vec3(1.0, 0.93, 0.84);

/**
 * One layer of smoke: x = volume, y = wisp. The second read warps the first; both rise, but drift
 * sideways in opposite directions: the shape changes by itself instead of sliding as a whole.
 */
vec2 smokeLayer(vec2 p, float scale, vec2 wind, float seed) {
  vec2 broad = texture(uSmoke, p * scale * 0.43 - vec2(-wind.x, wind.y) * uTime * 0.6 + seed * 1.7).bg;
  vec4 fine = texture(uSmoke, p * scale - wind * uTime + seed + (broad - 0.5) * 0.22);
  return vec2(smoothstep(0.22, 0.86, fine.r * 0.62 + broad.x * 0.42), fine.g * fine.g);
}

${SPOTLIGHT}
float hash(vec2 p) {
  vec3 a = fract(vec3(p.xyx) * 0.1031);
  a += dot(a, a.yzx + 33.33);
  return fract((a.x + a.y) * a.z);
}
`;
const FRAGMENT_END = `
void main() {
  float portrait = step(uScreen.x, uScreen.y);
  vec2 p = (gl_FragCoord.xy * 2.0 - uScreen) / uScreen.y;
  vec3 c = paintStage(p, uScreen.x / uScreen.y);
  for (int i = 0; i < 2; i++) {
    vec2 n = (p - uCalmZones[i].xy) / uCalmZones[i].zw;
    c *= 1.0 - 0.62 * exp(-dot(n, n) * mix(0.9, 0.7, portrait));
  }
  // With everything lit, whatever is thin goes back to black and the drawing of the light remains.
  c *= c / (c + (0.075 + 0.08 * portrait) * uSmokeClearing + 1e-4);
  c = 1.0 - exp(-c);
  c = mix(12.92 * c, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c = max(c, vec3(0.016, 0.016, 0.019));
  outColor = vec4(c + (hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + 71.7) - 1.0) * 0.008, 1.0);
}`;

/**
 * A few beams on a high rig, a broad backlight behind the body and low haze. Almost everything
 * around stays black: that is what makes light look like light and the guitar stand out.
 */
const STAGE_PAINTING = /* glsl */ `
vec3 paintStage(vec2 p, float aspect) {
  // Portrait screen: fewer, narrower spotlights, and the rig stays out of the frame.
  float portrait = step(aspect, 1.0);
  float beamFit = mix(1.0, 0.55, portrait);
  vec2 fromCenter = p - uCenter;
  vec2 ellipse = fromCenter / vec2(1.0 + 0.3 * aspect, 1.0);
  // At the burst the smoke thins out behind the guitar. Only the density changes: the shape never
  // changes size.
  float clearing = 1.0 - 0.45 * uSmokeClearing * exp(-dot(ellipse, ellipse) * 3.0);

  vec2 a = smokeLayer(p, 0.21, vec2(0.004, 0.006), 0.13);
  vec2 b = smokeLayer(p, 0.47, vec2(-0.008, 0.013), 0.57);
  // The sea of haze: flattened, because it runs along the floor.
  vec2 d = smokeLayer(p * vec2(0.6, 1.3), 0.38, vec2(0.014, 0.002), 0.81);
  float groundHaze = smoothstep(0.25, -0.75, p.y - (d.x - 0.5) * 0.8) * (0.25 + 0.75 * d.x + 0.5 * d.y);
  float far = (a.x * 0.62 + a.y * 0.40) * clearing;
  float near = (b.x * 0.40 + b.y * 0.75) * clearing;
  float density = far * 0.6 + near * 0.6;
  // What is closer to the light shades what comes after it: this gives the smoke body.
  float above = smokeLayer(p + vec2(0.0, 0.09), 0.21, vec2(0.004, 0.006), 0.13).x;
  float relief = clamp(1.0 + 1.6 * (a.x - above), 0.45, 1.7);

  float rigHeight = mix(0.87, 1.04, portrait);
  float lampRadius = mix(0.030, 0.022, portrait);
  vec3 c = vec3(0.0);
  #define SPOTLIGHT(i, X, Y, ANGLE, SPREAD, REACH, COLOR, F, AIR) { vec2 l = vec2(uArea.x + X * uArea.y, rigHeight + Y); \
    c += COLOR * uSpotlights[i] * F * (beam(p, l, ANGLE * mix(1.0, 0.8, portrait), SPREAD * beamFit, REACH) * (0.16 + 2.3 * AIR) * relief + lamp(p, l, lampRadius * (0.7 + F * 0.4)) * 0.9); }
  SPOTLIGHT(0, -0.16, 0.03, 0.02, 0.20, 1.0, WARM_WHITE, 1.0, far)
  SPOTLIGHT(1, 0.36, -0.02, -0.16, 0.10, 0.6, WARM_WHITE, 0.55 * (1.0 - portrait), near)
  SPOTLIGHT(2, -0.66, -0.03, 0.34, 0.13, 1.1, uColor, 1.5, far)
  SPOTLIGHT(3, -0.40, 0.02, 0.20, 0.055, 0.7, uColor, 0.7 * (1.0 - portrait), near)
  SPOTLIGHT(4, 0.62, 0.02, -0.36, 0.17, 1.1, uColor, 1.4, far)
  SPOTLIGHT(5, 0.90, -0.04, -0.62, 0.07, 0.8, uAccentColor, 0.7, near)

  // The backlight with no visible source: the smoke lights up behind the body and outlines it.
  vec2 k = (p - mix(uCenter, uFoot, 0.45) - vec2(0.0, 0.12)) / (vec2(0.62, 0.55) * mix(1.0, 0.75, portrait));
  c += WARM_WHITE * uSpotlights[0] * (0.20 + 0.26 * uDarkGuitar) * (1.0 - 0.35 * uSmokeClearing) * exp(-dot(k, k) * 1.5) * (0.12 + 1.7 * density) * relief;
  // The floor haze picks up what is left of each light, on that light's side.
  float side = p.x / aspect;
  c += groundHaze * groundHaze * (uColor * (0.20 * uSpotlights[2] * exp(-pow(side + 0.75, 2.0) * 2.2) + 0.18 * uSpotlights[4] * exp(-pow(side - 0.65, 2.0) * 2.6))
    + WARM_WHITE * (0.13 - 0.09 * uSmokeClearing) * uSpotlights[0] * exp(-side * side * 4.0));
  c += uColor * density * density * 0.020 * (uSpotlights[2] + uSpotlights[4]);

  // In the dark: almost nothing, a little of the rim light and one step up per fret.
  vec2 q = (p - mix(uFoot, uTip, uRimSweep.x)) * vec2(1.0, 1.3);
  c += WARM_WHITE * uRimSweep.y * (far * far + 0.6 * near * near) * 0.13 * exp(-dot(q, q) * 2.6);
  vec2 fromFrets = p - mix(uFoot, uTip, 0.72);
  c += mix(uColor, vec3(1.0), 0.6) * uLitFrets * (1.0 - 0.7 * uSmokeClearing) * density * density * 0.05 * exp(-dot(fromFrets, fromFrets) * 1.6);
  return c + vec3(0.75, 0.85, 1.0) * uHaze * (0.030 * groundHaze * groundHaze + 0.012 * density * density);
}`;

const linear = (hex: string) =>
  [1, 3, 5].map((i) => {
    const v = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
/** The same color with its strongest channel at 1: strength belongs to the light, not the paint. */
function toVividColor(hex: string): [number, number, number] {
  const c = linear(hex);
  const max = Math.max(...c, 0.001);
  return c.map((v) => v / max) as [number, number, number];
}

function buildProgram(gl: WebGL2RenderingContext, fragmentSource: string): WebGLProgram {
  const p = gl.createProgram();
  for (const [shaderType, source] of [
    [gl.VERTEX_SHADER, VERTEX_SHADER],
    [gl.FRAGMENT_SHADER, fragmentSource],
  ] as const) {
    const s = gl.createShader(shaderType)!;
    gl.shaderSource(s, source);
    gl.compileShader(s);
    gl.attachShader(p, s);
    gl.deleteShader(s);
  }
  gl.linkProgram(p);
  return p;
}

/** Waits for compilation without blocking the page, where the browser allows it. */
async function waitForProgram(gl: WebGL2RenderingContext, p: WebGLProgram) {
  const ext = gl.getExtension("KHR_parallel_shader_compile");
  while (ext && !gl.isContextLost() && !gl.getProgramParameter(p, ext.COMPLETION_STATUS_KHR))
    await new Promise((r) => setTimeout(r, 16));
  if (!gl.getProgramParameter(p, gl.LINK_STATUS))
    throw new Error(`The stage did not compile: ${gl.getProgramInfoLog(p)}`);
}

const TILE_SIZE = 512;
/** Of the spotlights and what they light. Above this, the background competes with the guitar. */
const INTENSITY = 0.72;

/** null when there is no WebGL 2: the CSS stage stays. */
export async function createShowStage(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  painting = STAGE_PAINTING,
): Promise<ShowStage | null> {
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: "high-performance",
  }) as WebGL2RenderingContext | null;
  if (!gl) return null;
  const bakeProgram = buildProgram(gl, BAKE_FRAGMENT);
  const paintProgram = buildProgram(gl, COMMON + painting + FRAGMENT_END);
  await Promise.all([waitForProgram(gl, bakeProgram), waitForProgram(gl, paintProgram)]);

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 8, gl.RGBA8, TILE_SIZE, TILE_SIZE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  gl.useProgram(bakeProgram);
  // First a small version, for the page to cut out the wisps that drift past the name.
  const smallPixels = new Uint8Array(WISPS_SIZE ** 2 * 4);
  gl.viewport(0, 0, WISPS_SIZE, WISPS_SIZE);
  gl.uniform1f(gl.getUniformLocation(bakeProgram, "uSize"), WISPS_SIZE);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.readPixels(0, 0, WISPS_SIZE, WISPS_SIZE, gl.RGBA, gl.UNSIGNED_BYTE, smallPixels);
  gl.viewport(0, 0, TILE_SIZE, TILE_SIZE);
  gl.uniform1f(gl.getUniformLocation(bakeProgram, "uSize"), TILE_SIZE);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(framebuffer);
  gl.deleteProgram(bakeProgram);
  gl.generateMipmap(gl.TEXTURE_2D);

  gl.useProgram(paintProgram);
  const locations = new Map<string, WebGLUniformLocation | null>();
  const u = (name: string) => {
    if (!locations.has(name)) locations.set(name, gl.getUniformLocation(paintProgram, name));
    return locations.get(name)!;
  };
  gl.uniform1i(u("uSmoke"), 0);
  let spotlightStrength = 1;

  return {
    wisps: new Uint8ClampedArray(WISPS_SIZE ** 2).map(
      (_, i) => (smallPixels[i * 4]! * smallPixels[i * 4 + 1]!) / 255,
    ),
    resize(width, height) {
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.uniform2f(u("uScreen"), width, height);
    },
    applyLook({ color, accentColor, isDark, strength }, { center, foot, tip, area, calmZones }) {
      spotlightStrength = strength;
      gl.uniform3fv(u("uColor"), toVividColor(color));
      gl.uniform3fv(u("uAccentColor"), toVividColor(accentColor));
      gl.uniform1f(u("uDarkGuitar"), isDark ? 1 : 0);
      gl.uniform2fv(u("uCenter"), center);
      gl.uniform2fv(u("uFoot"), foot);
      gl.uniform2fv(u("uTip"), tip);
      gl.uniform2fv(u("uArea"), area);
      gl.uniform4fv(u("uCalmZones[0]"), calmZones.flat());
    },
    draw({ haze, spotlights, rimSweep, litFrets, smokeClearing }, time) {
      gl.uniform1f(u("uTime"), time);
      gl.uniform1f(u("uHaze"), haze);
      gl.uniform1fv(
        u("uSpotlights[0]"),
        spotlights.map((v) => v * INTENSITY * spotlightStrength),
      );
      gl.uniform2fv(u("uRimSweep"), rimSweep);
      gl.uniform1f(u("uLitFrets"), litFrets);
      gl.uniform1f(u("uSmokeClearing"), smokeClearing);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
