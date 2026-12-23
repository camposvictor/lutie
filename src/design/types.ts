/** Contract shared by design, state, scene and editor. */

type OfficialModel = "stratocaster" | "xplorer" | "les-paul" | "warlock" | "marceline";

/** The published models, plus any id a shop adds to the catalog. */
export type BodyId = OfficialModel | (string & {});
export type HeadstockId = OfficialModel | (string & {});

export const PART_GROUPS = [
  "bodyFront",
  "bodyOutline",
  "neckFront",
  "neckBack",
  "headstockFront",
  /** Tuners and the cap between the neck and the headstock. */
  "tuners",
  "joystickBezel",
  "strumBarBezel",
  "buttonBezel",
  "whammyBezel",
  /** Joystick, two buttons and the whammy bar. */
  "controls",
  "strumBar",
  "frets",
  "engravedName",
  /** Base of the controls: the part of the neck that sits inside the body. */
  "controlPlate",
  /** Cap at the bottom end, next to the buttons. */
  "bottomCap",
] as const;
export type PartGroup = (typeof PART_GROUPS)[number];

export type HexColor = `#${string}`;
/** Palette id (e.g. "aqua-green") or a custom "#rrggbb" color in lowercase. */
export type ColorId = string;

export type FretMode = "secondary" | "notes" | "custom" | "led";

/** The cavaquinho lacks the plain neck section; it has no whammy and no name. */
export type GuitarSize = "guitar" | "cavaquinho";

/** Hollow is just the outline, without the front and back plates. */
export type BodyFill = "solid" | "hollow";

export interface Design {
  size: GuitarSize;
  body: BodyId;
  headstock: HeadstockId | null;
  primary: ColorId;
  secondary: ColorId;
  /** Only the groups that stray from their primary or secondary default. */
  colors: Partial<Record<PartGroup, ColorId>>;
  frets: FretMode;
  /** Only has a visual effect when frets === "led". */
  ledLit: boolean;
  /** Follows from size and fill: the solid guitar always has it, everything else never does. */
  whammy: boolean;
  fill: BodyFill;
  /** Empty = no name. At most ENGRAVED_NAME_MAX characters. */
  engravedName: string;
}

export const ENGRAVED_NAME_MAX = 15;

export interface Finish {
  /** Material color in 3D, not the picker's. */
  hex: HexColor;
  translucent: boolean;
  /** Light color when the LED is lit; null when there is no light. */
  light: HexColor | null;
}

/** Everything the scene needs to know about color. */
export interface Appearance {
  groups: Record<Exclude<PartGroup, "frets">, Finish>;
  /** From headstock to body: green, red, yellow, blue, orange. */
  frets: [Finish, Finish, Finish, Finish, Finish];
}

export interface Price {
  base: number;
  extras: { label: string; value: number }[];
  total: number;
  /** Labels of items without a published price. Not included in the total. */
  onRequest: string[];
}

/** The guitar's two colors: the main one and the one for the details. */
export type ColorRole = "primary" | "secondary";

export interface DesignState {
  design: Design;
  /** Focused group: editor and camera follow it. null = whole guitar. */
  focus: PartGroup | null;
  canUndo: boolean;
  canRedo: boolean;
  /** Applies the change and records it in the history. */
  update: (patch: Partial<Design>) => void;
  /** A null color returns the group to its primary or secondary default. */
  paint: (group: PartGroup, color: ColorId | null) => void;
  /** Changes one of the two colors, and the parts that use it. */
  paintRole: (colorRole: ColorRole, color: ColorId) => void;
  /** Removes the parts' own colors. Without a role, goes back to the two colors. */
  resetParts: (colorRole?: ColorRole) => void;
  replace: (design: Design) => void;
  /** Changes only colors. */
  randomize: () => void;
  undo: () => void;
  redo: () => void;
  setFocus: (group: PartGroup | null) => void;
}
