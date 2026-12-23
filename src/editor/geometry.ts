/** Guitar measurements and outlines, in millimeters with Y pointing down. No color and no React. */
import type { BodyId, Design, PartGroup, HeadstockId } from "../design";
import {
  getBodyDrawing,
  getHeadstockDrawing,
  getNeckBackRelief,
  hasBodyDrawing,
} from "./silhouettes";

/** Drawing of a part, in millimeters, with Y pointing down. */
export interface Shape {
  viewBox: [x: number, y: number, width: number, height: number];
  paths: string[];
  /** When present, the shape is only the line, with this thickness. */
  strokeWidth?: number;
  /** The part's relief, as thin lines. */
  relief?: string;
  /** The neighboring part, faded, for when the part alone does not tell where it goes. */
  neighbor?: string;
}

export const roundedRectPath = (x: number, y: number, width: number, height: number, r: number) =>
  `M${x + r} ${y}h${width - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${height - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - width}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - height}a${r} ${r} 0 0 1 ${r} ${-r}z`;
export const circlePath = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;

/** Bounds of an outline from silhouettes.ts, which only has absolute points. */
function measureExtents(d: string) {
  const n = d.match(/-?[\d.]+/g)!.map(Number);
  const x = n.filter((_, i) => i % 2 === 0);
  const y = n.filter((_, i) => i % 2 === 1);
  const [left, right, top, base] = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
  return { left, right, top, base, width: right - left, height: base - top };
}
type Extents = ReturnType<typeof measureExtents>;

const extentsByOutline = new Map<string, Extents>();
function extentsOf(outline: string): Extents {
  let extents = extentsByOutline.get(outline);
  if (!extents) extentsByOutline.set(outline, (extents = measureExtents(outline)));
  return extents;
}
export const getBodyExtents = (id: string) => extentsOf(getBodyDrawing(id).outline);
export const getHeadstockExtents = (id: HeadstockId) => extentsOf(getHeadstockDrawing(id).outline);

/** Which body to draw: on the cavaquinho, its own smaller one when there is one. */
export function bodyDrawingId({ size }: Pick<Design, "size">, body: BodyId): string {
  const mini = `${body}-mini`;
  return size === "cavaquinho" && hasBodyDrawing(mini) ? mini : body;
}

const paddedBounds = ({ left, right, top, base }: Extents, padding: number): Shape["viewBox"] => {
  return [left - padding, top - padding, right - left + 2 * padding, base - top + 2 * padding];
};

/**
 * Same height for all: the bodies keep their real proportions to each other, resting on the same
 * line.
 */
const BODY_BOUNDS_HEIGHT = 326;
export function getBodyBounds(id: string): Shape["viewBox"] {
  const { left, right, base } = getBodyExtents(id);
  const half = Math.max(-left, right) + 9;
  return [-half, base + 9 - BODY_BOUNDS_HEIGHT, 2 * half, BODY_BOUNDS_HEIGHT];
}

/** The headstock drawings start at -398, where the neck ends. */
export const HEADSTOCK_BOUNDS: Shape["viewBox"] = [-68, -541, 136, 166];
export const NECK_CAP_PATH = roundedRectPath(-19, -399, 38, 9, 1);

export const tunersPath = (headstock: HeadstockId, radius: number) =>
  getHeadstockDrawing(headstock)
    .tuners.map(([x, y]) => circlePath(x, y, radius))
    .join("");

const FIXED_SHAPES: Record<
  Exclude<PartGroup, "bodyFront" | "bodyOutline" | "headstockFront" | "engravedName" | "frets">,
  Shape
> = {
  // The fret plate: five openings at the top and the plain neck below.
  neckFront: {
    viewBox: [-46, -67, 92, 134],
    paths: [
      roundedRectPath(-23, -66, 46, 132, 4) +
        [0, 1, 2, 3, 4].map((i) => roundedRectPath(-15, -58 + i * 17.5, 30, 13, 4)).join(""),
    ],
  },
  neckBack: {
    viewBox: [-46, -67, 92, 134],
    paths: [roundedRectPath(-23, -66, 46, 132, 9)],
    // The two long covers on the back.
    relief: roundedRectPath(-9, -52, 18, 46, 4) + roundedRectPath(-9, 6, 18, 46, 4),
  },
  tuners: {
    viewBox: [-38, -36, 76, 72],
    paths: [circlePath(-17, -16, 17), circlePath(20, -10, 17), circlePath(-8, 18, 17)],
    relief: circlePath(-17, -16, 10) + circlePath(20, -10, 10) + circlePath(-8, 18, 10),
  },
  joystickBezel: {
    viewBox: [-30, -30, 60, 60],
    paths: [roundedRectPath(-28, -24, 56, 48, 12) + circlePath(0, 0, 17)],
  },
  strumBarBezel: {
    viewBox: [-44, -45, 88, 90],
    paths: [roundedRectPath(-21, -44, 42, 88, 9) + roundedRectPath(-11, -34, 22, 68, 3)],
  },
  buttonBezel: {
    viewBox: [-30, -31, 60, 62],
    paths: [roundedRectPath(-24, -29, 48, 58, 10) + circlePath(-8, -11, 9) + circlePath(8, 11, 9)],
  },
  // The upright slot, with the whammy coming out of it.
  whammyBezel: {
    viewBox: [-46, -46, 92, 92],
    paths: [roundedRectPath(-23, -26, 46, 71, 9) + roundedRectPath(-12, -15, 24, 48, 4)],
    neighbor: roundedRectPath(-9, -45, 18, 70, 4),
  },
  controls: {
    viewBox: [-36, -35, 72, 70],
    paths: [
      circlePath(-14, -15, 18),
      circlePath(-23, 21, 10),
      circlePath(2, 23, 10),
      roundedRectPath(16, -34, 17, 68, 4),
    ],
    relief: circlePath(-14, -15, 10),
  },
  strumBar: {
    viewBox: [-42, -43, 84, 86],
    paths: [roundedRectPath(-15, -42, 30, 84, 5)],
    relief: "M0-34V34",
  },
  controlPlate: {
    viewBox: [-46, -67, 92, 134],
    paths: [
      roundedRectPath(-23, -66, 46, 132, 4) +
        roundedRectPath(-15, -58, 30, 23, 6) +
        roundedRectPath(-15, -29, 30, 56, 6) +
        roundedRectPath(-15, 33, 30, 25, 6),
    ],
  },
  // The bar that closes the bottom of the neck, below the buttons.
  bottomCap: {
    viewBox: [-40, -40, 80, 80],
    paths: [roundedRectPath(-30, 19, 60, 17, 4)],
    neighbor:
      "M-26-36H26V14H-26z" +
      roundedRectPath(-17, -29, 34, 36, 8) +
      circlePath(-6, -17, 6) +
      circlePath(6, -5, 6),
  },
};

/**
 * The cutout of a part; `null` for the name, which is a letter. The frets have their own drawing.
 */
export function shapeFor(group: Exclude<PartGroup, "frets">, design: Design): Shape | null {
  const body = bodyDrawingId(design, design.body);
  switch (group) {
    case "engravedName":
      return null;
    case "bodyOutline":
      return {
        viewBox: paddedBounds(getBodyExtents(body), 17),
        paths: [getBodyDrawing(body).outline],
        strokeWidth: 30,
      };
    case "bodyFront":
      return {
        viewBox: paddedBounds(measureExtents(getBodyDrawing(body).front), 6),
        paths: [getBodyDrawing(body).front],
      };
    case "headstockFront": {
      const headstock = design.headstock ?? "stratocaster";
      return {
        viewBox: paddedBounds(getHeadstockExtents(headstock), 4),
        paths: [getHeadstockDrawing(headstock).outline],
        relief: tunersPath(headstock, 6),
      };
    }
    case "neckBack": {
      const shape = FIXED_SHAPES.neckBack;
      return { ...shape, relief: getNeckBackRelief() ?? shape.relief };
    }
    default:
      return FIXED_SHAPES[group];
  }
}

const TUBE_WIDTH = 15;
/**
 * The body without its front: a thick outline, plus the two sleeves when hollow. The lower sleeve
 * follows the same rule on every body.
 */
export function bodyBaseShape(
  body: string,
  isHollow: boolean,
): Pick<Shape, "paths" | "strokeWidth"> {
  const { outline, upperSleeve } = getBodyDrawing(body);
  if (!isHollow) return { paths: [outline], strokeWidth: 12 };
  const [from, to] = upperSleeve;
  const end = getBodyExtents(body).base;
  const m = TUBE_WIDTH / 2;
  return {
    paths: [
      outline,
      roundedRectPath(-28 + m, from + m, 56 - TUBE_WIDTH, to - from - TUBE_WIDTH, 1),
      roundedRectPath(-28 + m, 25 + m, 56 - TUBE_WIDTH, end - 25 - m, 1),
    ],
    strokeWidth: TUBE_WIDTH,
  };
}

/**
 * The whammy's place on the body. Slightly larger than the real one, so it reads in a small
 * drawing.
 */
export const whammyTransform = (body: BodyId) => {
  const [x, y] = getBodyDrawing(body).whammyOffset ?? [0, 0];
  return `translate(${54 + x} ${70 + y}) scale(1.3)`;
};
