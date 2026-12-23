/**
 * The poster ink: its shader and setup. `onScreen` is how the editor uses it, behind the live guitar;
 * without it, the ink prints around a picture, with a note lane. The uniform names are the contract
 * with whoever draws.
 */
import { MARGIN } from "./distance";

export const BLACK = "#0e0f12";
export const TOUCHES = 4;
export const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

const VERTEX_SHADER = `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`;
const fragmentShader = (onScreen: boolean) => `#version 300 es
${onScreen ? "#define ON_SCREEN" : ""}
precision highp float;
uniform vec2 uScreen, uAxis, uSun, uNotice;
uniform float uHeight, uWidth, uFrame, uOpen, uTable, uGap, uArt;
uniform mat3 uToArt;
uniform vec2 uButton[5];
uniform float uLane[5];
uniform vec3 uNote[5];
uniform vec3 uInk[3], uPrevious[3], uBlack;
uniform float uShape, uPreviousShape;
uniform vec4 uTouch[${TOUCHES}]; // x, y, age in frames, color
uniform sampler2D uSilhouette, uCrowd;
out vec4 outColor;

float hash(vec2 c) {
  vec3 q = fract(vec3(c.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 c) {
  vec2 i = floor(c), f = fract(c);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
}
float px;
float cut(float d) { return smoothstep(-px, px, d); }
// Halftone: coverage becomes dots that grow until they merge.
float halftone(vec2 p, float coverage, float angle, float mesh) {
  float s = sin(angle), c = cos(angle);
  vec2 g = mat2(c, -s, s, c) * p / mesh;
  vec2 f = fract(g) - .5;
  float r = length(f);
  // Above half, it is the holes that are round.
  float radius = sqrt(coverage / 3.1416) * 1.13;
  float hole = .7072 - sqrt((1. - coverage) / 3.1416) * 1.13;
  float solid = cut((radius - r) * mesh);
  float pierced = cut((length(abs(f) - .5) - (.7072 - hole)) * mesh);
  return coverage <= .01 ? 0. : coverage >= .99 ? 1. : coverage < .5 ? solid : pierced;
}
#ifdef ON_SCREEN
// The silhouette is already measured on screen, in px.
float distanceTo(vec2 p, float which) {
  return texture(uSilhouette, clamp(p / vec2(uWidth, uHeight), .002, .998)).r;
}
#else
float distanceTo(vec2 p, float which) {
  vec3 h = uToArt * vec3(p, 1.);
  vec2 a = h.xy / h.z; // -0.5 to 0.5 across the width; half of that in height
  vec2 t = vec2(a.x + .5 + ${MARGIN.toFixed(1)}, a.y + .25 + ${MARGIN.toFixed(1)})
    / vec2(${(1 + MARGIN * 2).toFixed(1)}, ${(0.5 + MARGIN * 2).toFixed(1)});
  vec2 outside = max(abs(t - .5) - .495, 0.) * vec2(${(1 + MARGIN * 2).toFixed(1)}, ${(0.5 + MARGIN * 2).toFixed(1)});
  vec2 d = texture(uSilhouette, clamp(t, .005, .995)).rg;
  return (mix(d.r, d.g, which) + length(outside) * 100.) * uArt / 100.;
}
#endif
void main() {
  vec2 here = vec2(gl_FragCoord.x, uScreen.y - gl_FragCoord.y) / uScreen.y * uHeight;
  px = uHeight / uScreen.y * .75;
  float unit = uArt / 1240.;
  unit = mix(1., unit, .6);
  // The scissors shake: every cutout changes a little every two frames.
  float phase = floor(uFrame / 2.);
  vec2 shake = vec2(noise(here / 34. + phase * 7.3), noise(here / 34. - phase * 5.1 + 40.)) - .5;
  vec2 fiber = vec2(noise(here / 3.), noise(here / 3. + 9.)) - .5;
  vec2 p = here + shake * 5. + fiber * 1.1;
  float paper = noise(here / 1.3) * .5 + noise(here / 5.) * .3 + noise(here / 60.) * .2;

  // The squeegee runs along the neck and leaves the new ink over the old one.
  vec2 up = vec2(uAxis.y, -uAxis.x);
  vec2 q = here - uButton[2];
  float along = -dot(q, uAxis), across = dot(q, up);
  float trail = noise(vec2(across / 9., 3.)) * .5 + noise(vec2(across / 60., 8.)) * .9;
  float reach = max(uWidth, uHeight) * 1.35;
  float front = (uOpen * 1.5 - trail * .3) * reach - reach * .3;
  float fresh = cut(front - along);
  float dry = smoothstep(120., 0., front - along) * step(uOpen, .999);
  fresh *= 1. - step(.62, noise(vec2(along / 40., across / 2.2))) * dry;
  float which = fresh > .5 ? uShape : uPreviousShape;
  vec3 field = fresh > .5 ? uInk[0] : uPrevious[0];
  vec3 deep = fresh > .5 ? uInk[1] : uPrevious[1];
  vec3 light = fresh > .5 ? uInk[2] : uPrevious[2];
  // During the pass the plates are off register, then they settle.
  vec2 misprint = vec2(3., 2.) + vec2(26., -15.) * (1. - uOpen) * step(.001, uOpen);

  // Ink 1: the poster color.
  vec3 color = field;

  // Ink 2: rays born from the guitar, halftone near it and solid at the edge.
  vec2 s = p + misprint - uSun;
  float far = length(s) / uArt;
  float turn = atan(s.y, s.x) / 6.28318 + .5 + floor(uFrame / 3.) * .0011;
  float n = 19.;
  float slice = floor(turn * n);
  float inside = fract(turn * n);
  float cutA = .1 + .2 * hash(vec2(mod(slice, n), 1.));
  float cutB = .62 + .24 * hash(vec2(mod(slice, n), 2.));
  float arc = 6.28318 * length(s) / n;
  float ray = cut((inside - cutA) * arc) * cut((cutB - inside) * arc);
  float shade = smoothstep(.12, .52, far + (noise(s / 90.) - .5) * .1);
  float mesh = 8.5 * unit;
  float second = ray * halftone(here, shade, .4, mesh);
  float d = distanceTo(p + misprint, which);
  float dClean = distanceTo(p, which);

  // Echoes: stripes of the silhouette, thinner and thinner, moving outwards.
  float band = 46. * unit;
  float drift = d / band - floor(uFrame / 2.) * .0834;
  float thickness = .34 * (1. - smoothstep(1., 4.6, d / band));
  float echo = cut((thickness - abs(fract(drift) - .5)) * band) * step(.5, thickness * 40.);
  second = d < band * 4.6 ? mix(second, echo, step(.02, thickness)) : second;
  color = mix(color, deep, second);

  // Behind the menu, flat color only.
  float calm = smoothstep(64., 130., here.y);

#ifndef ON_SCREEN
  // The lane: a strip of dark paper the notes come down on.
  vec2 b = p - uButton[2];
  float side = dot(b, uAxis), above = dot(b, up);
  float strip = cut(uGap * 2.62 + above * .02 - abs(side)) * cut(above);
  float line = abs(fract(side / uGap) - .5) * uGap;
  color = mix(color, uBlack, strip);
  for (int i = 0; i < 5; i++) {
    float x = abs(dot(p - uButton[i], uAxis));
    float stripe = cut(uGap * .4 - x) * cut(above);
    float force = calm * (.1 + uLane[i] * .5 * (1. - smoothstep(0., uHeight * .55, above)));
    color = mix(color, uNote[i], stripe * halftone(here, force, .8, mesh * .8));
  }

  // Each note bursts behind its fret and pushes an echo of its color outwards.
  for (int i = 0; i < ${TOUCHES}; i++) {
    float age = uTouch[i].z;
    if (age > 9.) continue;
    vec3 note = uNote[int(uTouch[i].w)];
    vec2 e = p - uTouch[i].xy;
    // Straight-pointed star: the edge is the line between a tip and the next valley.
    float sector = 6.28318 / 15.;
    float g = atan(e.y, e.x) + age * .5 + uTouch[i].w;
    float whichTip = floor(g / sector);
    float halfAngle = abs(fract(g / sector) - .5) * sector;
    float size = (age < 1. ? 92. : age < 3. ? 158. : 172.) * unit;
    float outside = size * (.74 + .26 * hash(vec2(whichTip, uTouch[i].x)));
    vec2 A = vec2(outside, 0.), B = size * .5 * vec2(cos(sector * .5), sin(sector * .5));
    vec2 P = length(e) * vec2(cos(halfAngle), sin(halfAngle)), AB = B - A;
    // Positive on the side of the center.
    float star = (AB.x * (A.y - P.y) - AB.y * (A.x - P.x)) / length(AB);
    star *= sign(AB.x * A.y - AB.y * A.x);
    float hollow = length(e) - (age - 2.) * 38. * unit;
    float alive = step(age, 5.);
    color = mix(color, uBlack, cut(star + 7. * unit) * cut(hollow + 7. * unit) * alive);
    color = mix(color, note, cut(star) * cut(hollow) * alive);
    float wave = dClean - (10. + age * 30.) * unit;
    float near = calm * (1. - smoothstep(.1, .52, length(e) / uArt));
    float stripe = cut(13. * unit - abs(wave));
    color = mix(color, note, stripe * halftone(here, near * (1.15 - age * .11), .8, mesh * .8));
  }

#endif

  // Black: the crowd and the tear that meets the page.
  float hand = texture(uCrowd, (here + shake * 2.2 + fiber - misprint * .4) / vec2(uWidth, uHeight)).r;
  float entering = smoothstep(.45, .9, uOpen);
  // The floor rises behind the message, so it reads over black.
  float floorLine = mix(uTable - 8., min(uTable - 8., uNotice.y), smoothstep(-70., 0., p.x - uNotice.x));
  float tear = floorLine - (noise(vec2(p.x / 46., phase)) + noise(vec2(p.x / 9., 4.)) * .4) * 26.;
  float black = max(smoothstep(.42, .58, hand), cut(here.y - tear));

  // Wear: the ink misses where the paper is raised.
  float flaw = step(.83, paper) * .5 + step(.79, noise(here / 2. + 50.) * .6 + noise(here / 26.) * .4) * .5;
  color = mix(color, light, flaw * .32 * step(.02, uOpen));
  color *= .955 + .09 * paper;
  float blackInk = black * (1. - flaw * .1 * (1. - smoothstep(0., 60., here.y - tear)));
  color = mix(color, uBlack, blackInk);
  // Ink 3: the light outline that cuts out the guitar. Over the black, so the body does not sink into
  // the floor.
  float edge = distanceTo(p + vec2(-3., -4.) * unit + misprint * .3, which);
  color = mix(color, light, cut(11. * unit - edge) * step(.001, fresh * uOpen + step(.5, uPrevious[2].r)));
  outColor = vec4(color, 1.);
}`;

export type UniformLookup = (name: string) => WebGLUniformLocation | null;

/** `onScreen`: no lane or notes, and the silhouette measured in screen px. null: it did not compile. */
export function prepareInk(gl: WebGL2RenderingContext, onScreen = false): UniformLookup | null {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX_SHADER],
    [gl.FRAGMENT_SHADER, fragmentShader(onScreen)],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost())
      console.error("Poster ink:", gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, "p");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const locations = new Map<string, WebGLUniformLocation | null>();
  return (name) => {
    if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
    return locations.get(name)!;
  };
}

export function prepareTexture(
  gl: WebGL2RenderingContext,
  u: UniformLookup,
  unit: number,
  name: string,
) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [key, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
    [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ] as const)
    gl.texParameteri(gl.TEXTURE_2D, key, value);
  gl.uniform1i(u(name), unit);
}
