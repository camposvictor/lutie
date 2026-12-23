import { COLORS } from "../design/catalog/index";
import type { Design } from "../design";

/**
 * Backdrop light for each primary color, picked by eye on screen. It is the guitar's own color,
 * only deeper, so the guitar remains the most vivid point of the scene. Dark guitars need the
 * opposite: a light brighter than they are, but muted.
 */
const LIGHT_BY_COLOR: Record<string, string> = {
  black: "#8995a3",
  white: "#77736e",
  gray: "#34424d",
  "hot-pink": "#6a1660",
  "dark-purple": "#7a5ba6",
  lilac: "#4b3a86",
  red: "#8c0c13",
  orange: "#b03f08",
  yellow: "#e3b300",
  "avocado-green": "#5d6f0c",
  "military-green": "#4a8c6d",
  "mint-green": "#1c6b48",
  "aqua-green": "#0b5c52",
  "dark-blue": "#5468bd",
  "light-blue": "#0a5478",
};

const rgbChannels = (hex: string) =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

function colorDistance(a: string, b: string): number {
  const [x, y] = [rgbChannels(a), rgbChannels(b)];
  const r = (x[0] + y[0]) / 2;
  const [dr, dg, db] = [x[0] - y[0], x[1] - y[1], x[2] - y[2]];
  return (2 + r / 256) * dr * dr + 4 * dg * dg + (2 + (255 - r) / 256) * db * db;
}

/** The palette color that sets the light. A custom color uses the nearest one's. */
export function lightColorId({ primary }: Pick<Design, "primary">): string {
  if (!primary.startsWith("#")) return primary;
  return COLORS.reduce((a, b) =>
    colorDistance(b.picker, primary) < colorDistance(a.picker, primary) ? b : a,
  ).id;
}

/** The light follows only the primary color: a rule people notice on the first change. */
export const backdropLightFor = (design: Pick<Design, "primary">): string =>
  LIGHT_BY_COLOR[lightColorId(design)] ?? LIGHT_BY_COLOR["gray"]!;

/** Dark guitars: they need a light backdrop, and the shadow must not come close to their tone. */
const DARK_COLORS = new Set(["black", "dark-purple", "military-green", "dark-blue"]);

/**
 * The detail color counts too: it covers the sides and the whole back. Only gray is left out,
 * because it would vanish against the light backdrop.
 */
export function isDarkGuitar({ primary, secondary }: Pick<Design, "primary" | "secondary">) {
  const front = lightColorId({ primary });
  if (DARK_COLORS.has(front)) return true;
  return front !== "gray" && DARK_COLORS.has(lightColorId({ primary: secondary }));
}
