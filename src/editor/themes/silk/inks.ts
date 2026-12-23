import { toPickerHex } from "../../../design/catalog/index";
import type { Design } from "../../../design";

/** Inks of the finale poster, taken from the colors of the guitar. */
export interface Inks {
  /** The flat background. */
  field: string;
  /** Rays and echoes. */
  deep: string;
  /** The line that cuts the guitar out of the background. */
  outline: string;
}

export const CREAM = "#fff0d6";
export const BLACK = "#0e0f12";
/** For a guitar with no color at all. */
const DEFAULT_INKS = { field: "#d5281b", deep: "#8f0d3a" };

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toGamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const linearChannels = (hex: string) =>
  [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255)) as [
    number,
    number,
    number,
  ];

type Lab = [number, number, number];
export function oklab(hex: string): Lab {
  const [r, g, b] = linearChannels(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
export const colorDistance = (a: string, b: string): number => {
  const [x, y] = [oklab(a), oklab(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};
export function contrastRatio(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, blue] = linearChannels(hex);
    return 0.2126 * r + 0.7152 * g + 0.0722 * blue + 0.05;
  };
  return Math.max(luminance(a), luminance(b)) / Math.min(luminance(a), luminance(b));
}

/** Lightness, chroma and hue to sRGB; chroma gives way until the screen can show the color. */
function inkColor(L: number, chroma: number, hue: number): string {
  for (let c = chroma; ; c -= 0.01) {
    const [a, b] = [Math.max(c, 0) * Math.cos(hue), Math.max(c, 0) * Math.sin(hue)];
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
    const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
    const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const rgb = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ];
    if (c > 0 && rgb.some((v) => v < -0.001 || v > 1.001)) continue;
    const hex = rgb.map((v) =>
      Math.round(255 * toGamma(Math.min(1, Math.max(0, v))))
        .toString(16)
        .padStart(2, "0"),
    );
    return `#${hex.join("")}`;
  }
}

const hasHue = ([, a, b]: Lab) => Math.hypot(a, b) > 0.045;

/**
 * The hue is the guitar's; the lightness, the opposite: a vivid or light guitar asks for deep ink, a
 * dark one for vivid ink. The outline is cream, or black when the guitar is so light that cream would
 * vanish.
 */
export function inksFor({ primary, secondary }: Pick<Design, "primary" | "secondary">): Inks {
  const colors = [toPickerHex(primary), toPickerHex(secondary)];
  const [front, detail] = colors.map(oklab) as [Lab, Lab];
  const outline = colorDistance(colors[0]!, CREAM) < 0.16 ? BLACK : CREAM;
  const source = hasHue(front) ? front : hasHue(detail) ? detail : null;
  if (!source) return { ...DEFAULT_INKS, outline };
  const hue = Math.atan2(source[2], source[1]);
  const isVivid = front[0] < 0.46;
  return {
    field: inkColor(isVivid ? 0.56 : 0.41, 0.19, hue),
    deep: inkColor(isVivid ? 0.37 : 0.27, 0.15, hue - 0.45),
    outline,
  };
}
