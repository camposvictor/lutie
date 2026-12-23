import type { BackdropPainting } from "../scene/index";
import type { Design } from "../design";
import { lightColorId } from "./tint";

/** Guitars almost as light as the paper: for these, the paper goes one shade darker. */
const PALE_COLORS = new Set(["white", "yellow", "mint-green"]);

/** Product photo: light, neutral, seamless paper with the guitar's shadow on it. */
export const BACKDROP_PAINTING: BackdropPainting = {
  glsl: /* glsl */ `
      vec3 paint() {
        float lightness = 1.0 - 0.32 * length((q - vec2(-0.5, 0.5)) * vec2(0.45, 0.6));
        vec3 color = blend(B, A, lightness);
        return color * (1.0 - uShadow * (0.55 * nearShadow + 0.45 * farShadow));
      }`,
};

/** Weight of the shadow on the paper. */
export const SHADOW_STRENGTH = 0.5;

/** Colors A, B and C of the painting. */
export const getBackgroundColors = (design: Pick<Design, "primary">): [string, string, string] =>
  PALE_COLORS.has(lightColorId(design))
    ? ["#bbbdc0", "#8b8e92", "#000000"]
    : ["#cdcfd1", "#a0a3a6", "#000000"];
