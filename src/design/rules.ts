import {
  COLORS,
  NOTE_COLORS,
  STRUM_BAR_LIGHT_HEX,
  SILVER_HEX,
  PRICE_LABELS,
  formatReais,
  toMaterialHex,
} from "./catalog/index";
import {
  PART_GROUPS,
  type Finish,
  type Appearance,
  type ColorId,
  type ColorRole,
  type Design,
  type PartGroup,
  type HexColor,
  type Price,
} from "./types";
import type { PriceTable } from "./shop";

const PRIMARY_GROUPS: ReadonlySet<PartGroup> = new Set<PartGroup>([
  "bodyFront",
  "neckFront",
  "controlPlate",
  "headstockFront",
  "controls",
  "strumBar",
]);

/** Which of the two colors the group follows. */
export const getColorRole = (group: PartGroup): ColorRole =>
  PRIMARY_GROUPS.has(group) ? "primary" : "secondary";

/** Color the group would have without its own override. */
const getDefaultGroupColor = (design: Design, group: PartGroup): ColorId =>
  design[getColorRole(group)];

/**
 * Color chosen for the group. The frets' own color only counts in "custom" mode; in "notes" and
 * "led" modes, the final look comes from `resolveAppearance`.
 */
export function getGroupColor(design: Design, group: PartGroup): ColorId {
  const ownColor =
    group === "frets" && design.frets !== "custom" ? undefined : design.colors[group];
  return ownColor ?? getDefaultGroupColor(design, group);
}

function opaque(hex: HexColor): Finish {
  return { hex, translucent: false, light: null };
}

export function resolveAppearance(design: Design): Appearance {
  const led = design.frets === "led";
  const translucent = (light: HexColor): Finish => ({
    hex: SILVER_HEX,
    translucent: true,
    light: design.ledLit ? light : null,
  });
  const solid = (group: PartGroup) => opaque(toMaterialHex(getGroupColor(design, group)));

  const fret = (index: 0 | 1 | 2 | 3 | 4): Finish => {
    const note = NOTE_COLORS[index];
    if (led) return translucent(note);
    return design.frets === "notes" ? opaque(note) : solid("frets");
  };

  return {
    groups: {
      bodyFront: solid("bodyFront"),
      bodyOutline: solid("bodyOutline"),
      neckFront: solid("neckFront"),
      neckBack: solid("neckBack"),
      headstockFront: solid("headstockFront"),
      tuners: solid("tuners"),
      joystickBezel: solid("joystickBezel"),
      strumBarBezel: solid("strumBarBezel"),
      buttonBezel: solid("buttonBezel"),
      whammyBezel: solid("whammyBezel"),
      controls: solid("controls"),
      strumBar: led ? translucent(STRUM_BAR_LIGHT_HEX) : solid("strumBar"),
      engravedName: solid("engravedName"),
      controlPlate: solid("controlPlate"),
      bottomCap: solid("bottomCap"),
    },
    frets: [fret(0), fret(1), fret(2), fret(3), fret(4)],
  };
}

/**
 * The name sits on the neck section the cavaquinho lacks; whatever was typed comes back with the
 * guitar.
 */
export function hasEngravedName(design: Design): boolean {
  return design.size === "guitar" && design.engravedName.trim() !== "";
}

/** Whether the group's color shows on the current guitar. What does not show is not charged. */
export function isGroupColorVisible(design: Design, group: PartGroup): boolean {
  switch (group) {
    case "headstockFront":
      return design.headstock !== null;
    case "bodyFront":
      return design.fill === "solid";
    case "whammyBezel":
      return design.whammy;
    case "engravedName":
      return hasEngravedName(design);
    case "strumBar":
      return design.frets !== "led";
    case "frets":
      return design.frets === "secondary" || design.frets === "custom";
    default:
      return true;
  }
}

/** Whether a visible part uses a third color, or one of the two is not from the palette. */
export function isOutsideColorStandard(design: Design): boolean {
  return PART_GROUPS.some((group) => {
    if (!isGroupColorVisible(design, group)) return false;
    const color = getGroupColor(design, group);
    return color.startsWith("#") || isThirdColor(design, color);
  });
}

export const isThirdColor = ({ primary, secondary }: Design, color: ColorId): boolean =>
  color !== primary && color !== secondary;

export function calculatePrice(design: Design, prices: PriceTable): Price {
  const extras: Price["extras"] = [];
  const charge = (item: keyof typeof PRICE_LABELS, value: number) =>
    extras.push({ label: PRICE_LABELS[item], value });
  const isShort = design.size === "cavaquinho";
  const base = isShort ? prices.cavaquinho.base : prices.base;
  if (design.headstock !== null) charge("headstock", prices.extras.headstock);
  if (design.frets === "led") charge("led", prices.extras.led);
  if (design.whammy) charge("whammy", prices.extras.whammy);
  if (isShort && design.fill === "solid") charge("cavaquinhoSolid", prices.cavaquinho.solid);
  if (hasEngravedName(design)) charge("engravedName", prices.extras.engravedName);

  const onRequest: string[] = [];
  if (design.frets === "notes") onRequest.push(PRICE_LABELS.fretsNotes);
  if (isOutsideColorStandard(design)) {
    if (prices.colorFee === null) onRequest.push(PRICE_LABELS.colorFee);
    else charge("colorFee", prices.colorFee);
  }

  return {
    base,
    extras,
    total: extras.reduce((sum, extra) => sum + extra.value, base),
    onRequest,
  };
}

/** The total in one line; "desde" when something is still to be quoted. */
export function formatPrice(design: Design, prices: PriceTable): string {
  const { total, onRequest } = calculatePrice(design, prices);
  return `${onRequest.length > 0 ? "desde " : ""}${formatReais(total)}`;
}

/** Painting the frets turns on "custom" mode; resetting them to the default leaves it. */
export function paintGroup(design: Design, group: PartGroup, color: ColorId | null): Design {
  const colors = { ...design.colors };
  if (color === null) delete colors[group];
  else colors[group] = color;
  let { frets } = design;
  if (group === "frets") {
    if (color !== null) frets = "custom";
    else if (frets === "custom") frets = "secondary";
  }
  return { ...design, colors, frets };
}

/** Frets and engraved name are chosen separately: painting a color role leaves them alone. */
const GROUPS_OUTSIDE_ROLES: ReadonlySet<PartGroup> = new Set<PartGroup>(["frets", "engravedName"]);

/** Parts painted along with the role. Without `colorRole`, those of both colors. */
const getPartsInRole = (colorRole?: ColorRole): PartGroup[] =>
  PART_GROUPS.filter(
    (group) =>
      !GROUPS_OUTSIDE_ROLES.has(group) &&
      (colorRole === undefined || getColorRole(group) === colorRole),
  );

/** Parts whose color differs from their role's, among those visible on the guitar. */
export function getPartsWithOwnColor(design: Design, colorRole?: ColorRole): PartGroup[] {
  return getPartsInRole(colorRole).filter(
    (group) =>
      isGroupColorVisible(design, group) &&
      getGroupColor(design, group) !== getDefaultGroupColor(design, group),
  );
}

/** Returns the parts to their role's color. Without `colorRole`, goes back to the two colors. */
export function resetParts(design: Design, colorRole?: ColorRole): Design {
  const colors = { ...design.colors };
  for (const group of getPartsInRole(colorRole)) delete colors[group];
  return { ...design, colors };
}

/** The color applies to the whole role, including parts painted separately. */
export function paintRole(design: Design, colorRole: ColorRole, color: ColorId): Design {
  return { ...resetParts(design, colorRole), [colorRole]: color };
}

/**
 * Changes one of the two colors. The parts of the other role that had been switched to it follow
 * along, so the guitar stays within two colors.
 */
export function changeRoleColor(design: Design, colorRole: ColorRole, color: ColorId): Design {
  const colors = { ...design.colors };
  for (const group of PART_GROUPS) {
    if (colors[group] !== design[colorRole]) continue;
    if (getColorRole(group) !== colorRole) colors[group] = color;
    // Some links spell out a part's default color: it is not a choice to preserve.
    else if (design.primary !== design.secondary) delete colors[group];
  }
  return { ...design, colors, [colorRole]: color };
}

/**
 * Draws a primary and a secondary that differ from each other and clears the per-part colors, which
 * would hide the result. The primary always changes. The fret mode is kept; only in the full
 * customization do frets of their own color get a third one.
 */
export function randomizeColors(
  design: Design,
  isFull: boolean,
  random: () => number = Math.random,
): Design {
  const pickColor = (excluded: ColorId): ColorId => {
    const options = COLORS.filter((c) => c.id !== excluded);
    return options[Math.floor(random() * options.length)]?.id ?? excluded;
  };
  const primary = pickColor(design.primary);
  const secondary = pickColor(primary);
  const colors: Design["colors"] =
    design.frets === "custom" ? { frets: isFull ? pickColor(secondary) : primary } : {};
  return { ...design, primary, secondary, colors };
}
