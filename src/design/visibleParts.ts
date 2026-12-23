import { t } from "./language";
import {
  NOTE_COLORS,
  PART_GROUP_INFO,
  STRUM_BAR_LIGHT_HEX,
  SILVER_HEX,
  toPickerHex,
  relativeLuminance,
  getColorName,
} from "./catalog/index";
import {
  getGroupColor,
  PART_GROUPS,
  hasEngravedName,
  type ColorId,
  type Design,
  type PartGroup,
} from "./index";

const ORDERED_GROUPS = [...PART_GROUPS].sort(
  (a, b) => PART_GROUP_INFO[a].order - PART_GROUP_INFO[b].order,
);

/** Parts this guitar has, in catalog order. */
export function getVisibleGroups(design: Design): PartGroup[] {
  return ORDERED_GROUPS.filter((group) => {
    if (group === "headstockFront") return design.headstock !== null;
    if (group === "bodyFront") return design.fill === "solid";
    if (group === "whammyBezel") return design.whammy;
    if (group === "engravedName") return hasEngravedName(design);
    return true;
  });
}

const lacksSingleFretColor = (design: Design) => design.frets === "notes" || design.frets === "led";

/** Color selected in the palette; null when the frets have no single color. */
export function getSelectedColor(design: Design, group: PartGroup): ColorId | null {
  return group === "frets" && lacksSingleFretColor(design) ? null : getGroupColor(design, group);
}

export function describeColor(design: Design, group: PartGroup): string {
  if (group === "frets" && design.frets === "notes") return t("Cores das notas");
  if ((group === "frets" || group === "strumBar") && design.frets === "led")
    return t("Translúcido com LED");
  return getColorName(getGroupColor(design, group));
}

export function getFretColors(design: Design): string[] {
  if (design.frets === "notes" || (design.frets === "led" && design.ledLit))
    return [...NOTE_COLORS];
  const singleColor =
    design.frets === "led" ? SILVER_HEX : toPickerHex(getGroupColor(design, "frets"));
  return Array<string>(5).fill(singleColor);
}

/** With LED, the strum bar is translucent and takes the color of the light. */
export function getStrumBarColor(design: Design): string {
  if (design.frets !== "led") return toPickerHex(getGroupColor(design, "strumBar"));
  return design.ledLit ? STRUM_BAR_LIGHT_HEX : SILVER_HEX;
}

/** Black or white, whichever has more contrast on the color. */
export const getContrastingInk = (hex: string): string =>
  relativeLuminance(hex) > 0.179 ? "#1c1b19" : "#ffffff";
