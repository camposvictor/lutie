/**
 * Silkscreen drawing: hand-cut paper, torn edges and halftone, all as SVG paths. The editor only uses
 * `cutPaper`; the rest is for pages in the same theme.
 */

/** Seeded randomness: each piece is always cut the same way. */
export function seededRandom(seed: number): () => number {
  let s = seed * 2654435761;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const fixed = (v: number) => v.toFixed(1);
/** A small dot needs two decimals, or it comes out oval. */
const precise = (v: number) => v.toFixed(2);

/** Rectangle cut with a knife: corners out of square and sides in a few straight strokes. */
export function cutPaper(l: number, a: number, seed: number, slack = 1.6): string {
  const random = seededRandom(seed);
  const offset = (k: number) => (random() - 0.5) * 2 * k;
  const corners = [
    [0, 0],
    [l, 0],
    [l, a],
    [0, a],
  ].map(([x, y]) => [x! + offset(slack), y! + offset(slack)] as const);
  let d = "";
  corners.forEach(([x, y], i) => {
    const [nextX, nextY] = corners[(i + 1) % 4]!;
    const length = Math.hypot(nextX - x, nextY - y);
    const strokes = Math.max(1, Math.round(length / 74));
    d += `${i ? "L" : "M"}${fixed(x)} ${fixed(y)}`;
    for (let g = 1; g < strokes; g++) {
      const t = (g + offset(0.3)) / strokes;
      const outwards = offset(slack * 0.55);
      const [px, py] = [x + (nextX - x) * t, y + (nextY - y) * t];
      d +=
        i % 2 ? `L${fixed(px + outwards)} ${fixed(py)}` : `L${fixed(px)} ${fixed(py + outwards)}`;
    }
  });
  return `${d}Z`;
}

/** Band of ink that ends in torn paper: solid at the bottom, the edge on top. */
export function tearPaper(l: number, a: number, seed: number): string {
  const random = seededRandom(seed);
  let d = `M-2 ${fixed(a + 2)}`;
  let wave = a * 0.5;
  for (let x = -2; x < l + 14; x += 4 + random() * 11) {
    wave += (random() - 0.5) * a * 0.3 + (a * 0.45 - wave) * 0.09;
    wave = Math.max(2, Math.min(a - 3, wave));
    d += `L${fixed(x)} ${fixed(wave + (random() - 0.5) * 3)}`;
  }
  return `${d}L${fixed(l + 16)} ${fixed(a + 2)}Z`;
}

/** From ink coverage (0 to 1) to dot radius: past 0.78, neighboring dots merge. */
const dotRadius = (coverage: number) =>
  coverage < 0.785 ? Math.sqrt(coverage / Math.PI) : 0.5 + ((coverage - 0.785) / 0.215) * 0.21;
export const dot = (x: number, y: number, r: number) =>
  `M${precise(x - r)} ${precise(y)}a${precise(r)} ${precise(r)} 0 1 0 ${precise(2 * r)} 0a${precise(r)} ${precise(r)} 0 1 0 ${precise(-2 * r)} 0`;

/** Halftone at 45 degrees. `coverageAt` gets the position of the dot, in px. */
export function halftone(
  l: number,
  a: number,
  mesh: number,
  coverageAt: (x: number, y: number) => number,
): string {
  let d = "";
  const step = mesh * Math.SQRT1_2;
  for (let row = -1; row * step < a + mesh; row++)
    for (let x = row % 2 ? step : 0; x < l + mesh; x += step * 2) {
      const y = row * step;
      const c = Math.min(1, coverageAt(x, y));
      if (c > 0.012) d += dot(x, y, dotRadius(c) * mesh);
    }
  return d;
}

/** Repeating piece, to use as a mask or background in CSS. */
export const tile = (l: number, a: number, d: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${l}" height="${a}"><path d="${d}"/></svg>`,
  )}")`;

/** The gaps left by dry ink. */
export function flaws(side: number, seed: number): string {
  const random = seededRandom(seed);
  let d = "";
  let [x, y] = [side / 2, side / 2];
  for (let i = 0; i < 520; i++) {
    // In clusters, like ink that did not take to the fiber; a stray one here and there.
    const isStray = random() < 0.16;
    x = isStray ? random() * side : x + (random() - 0.5) * 46;
    y = isStray ? random() * side : y + (random() - 0.5) * 30;
    if (x < 4 || y < 4 || x > side - 4 || y > side - 4) continue;
    const r = 0.3 + random() ** 4 * 1.1;
    const sides = 5;
    for (let k = 0; k < sides; k++) {
      const t = (k / sides) * 6.283;
      const q = r * (0.6 + random() * 0.8);
      d += `${k ? "L" : "M"}${fixed(x + Math.cos(t) * q * 1.3)} ${fixed(y + Math.sin(t) * q)}`;
    }
    d += "Z";
  }
  return d;
}
