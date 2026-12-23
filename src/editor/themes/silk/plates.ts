/**
 * The two plates of Silk, cut with the same knife (`cutPaper`) and ready for `border-image`: the
 * corners keep the right size on any piece, and the editor's markup does not change.
 */
import { BLACK, CREAM } from "./inks";
import { cutPaper } from "./paper";

const [WIDTH, HEIGHT] = [240, 100];
/** Room around for the outline and the bottom plate, in px. Same as `--silk-plate` in variables.css. */
const ROOM = 6;
const ACCENT = "#d5281b";

type Variables = Record<`--${string}`, string>;

const toImage = (width: number, height: number, content: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${content}</svg>`,
  )}")`;

interface Plate {
  top: string;
  stroke: string;
  /** null: a single plate. */
  bottom?: string | null;
  /** How far the top one moves, in px: -1 under the mouse, 2 when pressed. */
  shift?: number;
}
export function createPlate({ top, stroke, bottom = ACCENT, shift = 0 }: Plate): string {
  const [x, y] = shift > 0 ? [0, shift] : [2, 3];
  const at = (dx: number, dy: number) => `transform="translate(${ROOM + dx} ${ROOM + dy})"`;
  return toImage(
    WIDTH + ROOM * 2,
    HEIGHT + ROOM * 2,
    (bottom
      ? `<path ${at(x, y)} fill="${bottom}" d="${cutPaper(WIDTH, HEIGHT, 95, 0.98)}"/>`
      : "") +
      `<path ${at(0, shift)} fill="${top}" stroke="${stroke}" stroke-width="2" stroke-linejoin="round" d="${cutPaper(WIDTH, HEIGHT, 90, 0.7)}"/>`,
  );
}

const cream = { top: CREAM, stroke: BLACK };
const black = { top: BLACK, stroke: CREAM };

let editing: Variables | undefined;
/** Drawn only when somebody asks for Silk. */
export function editingPlates(): Variables {
  editing ??= {
    "--plate-cream": createPlate(cream),
    "--plate-cream-hover": createPlate({ ...cream, top: "#fff", shift: -1 }),
    "--plate-cream-pressed": createPlate({ ...cream, top: "#ffc98f", shift: 2 }),
    "--plate-black": createPlate(black),
    "--plate-black-hover": createPlate({ ...black, top: "#2c2723", shift: -1 }),
    "--plate-black-pressed": createPlate({ ...black, top: "#8f0d3a", shift: 2 }),
    // Behind the group the guitar covers: light paper, without the second ink, which means action.
    "--plate-paper": createPlate({ top: "#fffaf0", stroke: BLACK, bottom: null }),
    // The stamp on the chosen option.
    "--check-stamp": toImage(
      28,
      28,
      `<path transform="translate(1 1)" fill="${BLACK}" d="${cutPaper(26, 26, 91, 1.4)}"/>` +
        `<path fill="none" stroke="${CREAM}" stroke-width="3.6" d="M6.5 13.6 11.6 19 20 7.6"/>`,
    ),
  };
  return editing;
}

let latest: { field: string; variables: Variables } | undefined;
/** In the finale, the bottom plate is the poster ink, taken from the guitar. */
export function finalePlates(field: string): Variables {
  if (latest?.field === field) return latest.variables;
  const light = { top: CREAM, stroke: CREAM, bottom: field };
  const variables: Variables = {
    "--finale-cream": createPlate(light),
    "--finale-cream-hover": createPlate({ ...light, top: "#fff", stroke: "#fff", shift: -1 }),
    "--finale-cream-pressed": createPlate({
      ...light,
      top: "#b9b0a0",
      stroke: "#b9b0a0",
      shift: 2,
    }),
    "--finale-black": createPlate({ ...black, bottom: field }),
    "--finale-black-hover": createPlate({ ...black, top: "#2c2723", bottom: field, shift: -1 }),
    "--finale-black-pressed": createPlate({ ...black, top: "#2c2723", bottom: field, shift: 2 }),
  };
  latest = { field, variables };
  return variables;
}
