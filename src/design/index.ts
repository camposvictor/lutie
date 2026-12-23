export * from "./types";
export { INITIAL_DESIGN, DEFAULT_DESIGN } from "./defaults";
export { normalizeColor, normalizeDesign, normalizeEngravedName } from "./normalize";
export {
  calculatePrice,
  formatPrice,
  getColorRole,
  getGroupColor,
  isGroupColorVisible,
  getPartsWithOwnColor,
  resolveAppearance,
  hasEngravedName,
  isThirdColor,
} from "./rules";
