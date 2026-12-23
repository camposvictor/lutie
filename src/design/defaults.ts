import type { Design } from "./types";

/** Neutral base: fills in whatever a design is missing. */
export const DEFAULT_DESIGN: Design = {
  size: "guitar",
  body: "stratocaster",
  headstock: "stratocaster",
  primary: "red",
  secondary: "white",
  colors: {},
  frets: "secondary",
  ledLit: true,
  whammy: true,
  fill: "solid",
  engravedName: "",
};

/** What a shop opens with when it does not choose its own `initialDesign`. */
export const INITIAL_DESIGN: Design = {
  ...DEFAULT_DESIGN,
  body: "les-paul",
  headstock: "les-paul",
  primary: "black",
  secondary: "aqua-green",
  frets: "led",
};
