/**
 * Px taken up below the guitar, from the screen edge to the top of whatever sits over it. Becomes
 * the guitar's framing margin and, in the CSS, `--toolbar-height` on the `.editor` element.
 */
const TOOLBAR_HEIGHTS = {
  /** Desktop, 800 px tall or more. */
  wide: 206,
  /** Desktop with a short screen. */
  short: 176,
  /** Phone in portrait, including the tools row. */
  narrow: 300,
  /** Phone in portrait, on the part list. */
  parts: 350,
};

/** `isPartListOpen`: the part list is open. */
export const toolbarHeight = (size: "wide" | "short" | "narrow", isPartListOpen: boolean) =>
  TOOLBAR_HEIGHTS[size === "narrow" && isPartListOpen ? "parts" : size];
