import { normalizeDesign } from "./normalize";
import { BODIES, HEADSTOCKS } from "./catalog/index";
import type { ColorId, Design, PartGroup, FretMode } from "./types";

/**
 * Format: version.model.colors.options[.part colors][.name]
 * Example: 1.00.6-1.011 (red and white Stratocaster, with whammy).
 *
 * APPEND ONLY, NEVER REORDER: the position in each list below is the code stored in links already
 * shared. Add new items at the end; reordering or removing any requires a new version. Bodies and
 * headstocks have their code in the catalog (`linkCode`), under the same rule.
 */
const VERSION = "1";
const NO_HEADSTOCK = "x";
const COLORS: readonly ColorId[] = [
  "black",
  "white",
  "gray",
  "hot-pink",
  "dark-purple",
  "lilac",
  "red",
  "orange",
  "yellow",
  "avocado-green",
  "military-green",
  "mint-green",
  "aqua-green",
  "dark-blue",
  "light-blue",
];
const PART_GROUPS: readonly PartGroup[] = [
  "bodyFront",
  "bodyOutline",
  "neckFront",
  "neckBack",
  "headstockFront",
  "tuners",
  "joystickBezel",
  "strumBarBezel",
  "buttonBezel",
  "whammyBezel",
  "controls",
  "strumBar",
  "frets",
  "engravedName",
  "controlPlate",
  "bottomCap",
];
const FRET_MODES: readonly FretMode[] = ["secondary", "notes", "custom", "led"];

/** Headroom over the longest possible link, about 220 characters. */
const MAX_LENGTH = 512;

function toCode<T>(list: readonly T[], item: T): string {
  return list.indexOf(item).toString(36);
}

function fromCode<T>(list: readonly T[], char: string | undefined): T | undefined {
  return char ? list[Number.parseInt(char, 36)] : undefined;
}

type LinkedModel = { id: string; linkCode: string };
const toModelCode = (list: readonly LinkedModel[], id: string): string =>
  list.find((model) => model.id === id)!.linkCode;
/** A model this site does not have gives undefined, and the whole link turns out invalid. */
const fromModelCode = (list: readonly LinkedModel[], code: string | undefined) =>
  list.find((model) => model.linkCode === code)?.id;

const encodeColor = (color: ColorId): string =>
  color.startsWith("#") ? color.slice(1) : toCode(COLORS, color);

const decodeColor = (text = ""): ColorId | undefined =>
  text.length === 6 ? `#${text}` : fromCode(COLORS, text);

function encodeText(text: string): string {
  const binary = String.fromCharCode(...new TextEncoder().encode(text));
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function decodeText(text: string): string {
  const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

/** Short, canonical text with only letters, digits, dots, hyphens and underscores. */
export function encodeDesign(design: Design): string {
  const d = normalizeDesign(design);
  const partColors = PART_GROUPS.flatMap((group) => {
    const color = d.colors[group];
    return color ? [toCode(PART_GROUPS, group) + encodeColor(color)] : [];
  });
  return (
    [
      VERSION,
      toModelCode(BODIES, d.body) +
        (d.headstock === null ? NO_HEADSTOCK : toModelCode(HEADSTOCKS, d.headstock)),
      `${encodeColor(d.primary)}-${encodeColor(d.secondary)}`,
      toCode(FRET_MODES, d.frets) +
        Number(d.ledLit) +
        Number(d.whammy) +
        (["", "1", "2", "3"][Number(d.fill === "hollow") + 2 * Number(d.size === "cavaquinho")] ??
          ""),
      partColors.join("-"),
      encodeText(d.engravedName),
    ]
      .join(".")
      // Chat apps tend to leave a trailing dot out of the link.
      .replace(/\.+$/, "")
  );
}

/**
 * The solid guitar without a whammy no longer exists. Links to it are still out there, and open with
 * the whammy.
 */
function upgradeText(text: string, { size, fill }: Design): string {
  if (size !== "guitar" || fill !== "solid") return text;
  const fields = text.split(".");
  fields[3] = fields[3]!.replace(/^(..)0$/, (_, start) => `${start}1`);
  return fields.join(".");
}

/** Untrusted input: never throws, and returns null if anything is invalid. */
export function decodeDesign(text: string): Design | null {
  if (typeof text !== "string" || text.length > MAX_LENGTH) return null;
  try {
    const [version, modelCode = "", colors = "", options = "", partColors = "", engravedName = ""] =
      text.split(".");
    if (version !== VERSION) return null;
    const [primary, secondary] = colors.split("-");
    const design = normalizeDesign({
      body: fromModelCode(BODIES, modelCode[0]),
      headstock: modelCode[1] === NO_HEADSTOCK ? null : fromModelCode(HEADSTOCKS, modelCode[1]),
      primary: decodeColor(primary),
      secondary: decodeColor(secondary),
      frets: fromCode(FRET_MODES, options[0]),
      ledLit: options[1] === "1",
      whammy: options[2] === "1",
      // Bit sum: 1 for the hollow body, 2 for the cavaquinho.
      fill: Number(options[3] ?? 0) & 1 ? "hollow" : "solid",
      size: Number(options[3] ?? 0) & 2 ? "cavaquinho" : "guitar",
      colors: Object.fromEntries(
        partColors
          .split("-")
          .map((part) => [fromCode(PART_GROUPS, part[0]) ?? "", decodeColor(part.slice(1))]),
      ),
      engravedName: decodeText(engravedName),
    });
    // Any invalid, extra or repeated field yields a text different from the one received.
    return encodeDesign(design) === upgradeText(text, design) ? design : null;
  } catch {
    return null;
  }
}

/** Design text in a "#g=..." fragment; null if the fragment has none. */
export function readFragment(hash: string): string | null {
  return /^#(?:.*&)?g=([^&]*)/.exec(hash)?.[1] ?? null;
}

/** The design goes in the fragment, which the browser does not send to the server. */
export function buildShareLink(design: Design, url: string): string {
  return `${url.split("#")[0]}#g=${encodeDesign(design)}`;
}
