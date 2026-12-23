import type { Design } from "../types";

export interface Preset {
  id: string;
  name: string;
  design: Design;
}

function preset(id: string, name: string, overrides: Partial<Design>): Preset {
  return {
    id,
    name,
    design: {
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
      ...overrides,
    },
  };
}

/** Only guitars within their own two colors; the neck buttons may have the five of the game. */
export const PRESETS: readonly Preset[] = [
  preset("arcade", "Fliperama", {
    body: "xplorer",
    headstock: "xplorer",
    primary: "white",
    secondary: "black",
    colors: { neckFront: "black", headstockFront: "black", strumBar: "black" },
    frets: "notes",
  }),
  preset("lime", "Limão", {
    primary: "avocado-green",
    secondary: "black",
    colors: { neckFront: "black", headstockFront: "black", tuners: "avocado-green" },
    frets: "notes",
  }),
  preset("ember", "Brasa", {
    body: "warlock",
    headstock: "warlock",
    primary: "red",
    secondary: "black",
    frets: "led",
  }),
  preset("tuxedo", "Fraque", {
    body: "marceline",
    headstock: "marceline",
    primary: "black",
    secondary: "white",
  }),
  preset("dusk", "Crepúsculo", {
    body: "les-paul",
    headstock: null,
    primary: "dark-purple",
    secondary: "orange",
    frets: "led",
  }),
];
