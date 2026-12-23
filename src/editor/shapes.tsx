import type { CSSProperties, ReactNode } from "react";
import { toPickerHex, relativeLuminance } from "../design/catalog/index";
import type { BodyId, Design, PartGroup, HeadstockId } from "../design";
import { getStrumBarColor, getFretColors } from "../design/visibleParts";
import {
  bodyBaseShape,
  bodyDrawingId,
  getBodyBounds,
  shapeFor,
  whammyTransform,
  HEADSTOCK_BOUNDS,
  roundedRectPath,
  NECK_CAP_PATH,
  tunersPath,
  type Shape,
} from "./geometry";
import { targetColor, type PaintTarget } from "./editorLogic";
import { getBodyDrawing, getHeadstockDrawing } from "./silhouettes";

const contrastRatio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const DARK_BACKGROUND_LUMINANCE = relativeLuminance("#141518");
const LIGHT_PANEL_LUMINANCE = relativeLuminance("#eceef1");

/**
 * Hairline around colors that vanish on the dark or the light background. The CSS shows the one
 * that applies to the theme.
 */
export function hairlineClass(hex: string): string | undefined {
  const l = relativeLuminance(hex);
  if (contrastRatio(l, DARK_BACKGROUND_LUMINANCE) < 2) return "editor-hairline-on-dark";
  return contrastRatio(l, LIGHT_PANEL_LUMINANCE) < 1.7 ? "editor-hairline-on-light" : undefined;
}

/** Seam between parts of the same color. */
const seamColor = (hex: string) =>
  relativeLuminance(hex) < 0.06 ? "rgb(255 255 255 / 0.55)" : "rgb(0 0 0 / 0.3)";

/**
 * One piece of the drawing. Directly on the background, it gets the hairline for colors that
 * vanish; over another piece of a similar color, the seam. Both have the same on-screen thickness
 * at any size.
 */
function PaintedPath({
  d,
  hex,
  colorBelow,
  className = "",
}: {
  d: string;
  hex: string;
  colorBelow?: string;
  className?: string;
}) {
  const blendsIn =
    colorBelow !== undefined &&
    contrastRatio(relativeLuminance(hex), relativeLuminance(colorBelow)) < 1.35;
  return (
    <path
      d={d}
      fill={hex}
      fillRule="evenodd"
      className={
        `${className} ${colorBelow === undefined ? (hairlineClass(hex) ?? "") : ""}`.trim() ||
        undefined
      }
      stroke={blendsIn ? seamColor(hex) : undefined}
      strokeWidth="1.25"
      vectorEffect="non-scaling-stroke"
    />
  );
}

interface CutoutProps {
  shape: Shape | null;
  color: string;
  letter?: string;
  /** Only the dotted line, for "outra cor". */
  isEmpty?: boolean;
  children?: ReactNode;
  style?: CSSProperties;
}

/**
 * A part cut out in its own color. The "current" outline is always in the SVG; the CSS decides when
 * to show it.
 */
export function Cutout({ shape, color, letter = "A", isEmpty, children, style }: CutoutProps) {
  if (!shape)
    return (
      <svg className="editor-cutout" viewBox="4 2 56 56" aria-hidden="true" style={style}>
        <text className="editor-letter editor-ring" x="32" y="54" strokeWidth="13">
          {letter}
        </text>
        <text className="editor-letter editor-gap" x="32" y="54" strokeWidth="7">
          {letter}
        </text>
        <text
          className={`editor-letter ${isEmpty ? "editor-empty" : (hairlineClass(color) ?? "")}`}
          x="32"
          y="54"
          fill={isEmpty ? "none" : color}
          strokeWidth={isEmpty ? 2 : 3}
        >
          {letter}
        </text>
        {children}
      </svg>
    );
  const { viewBox, paths, strokeWidth = 0 } = shape;
  // One unit is about 1 px when the cutout is 64 px tall.
  const u = viewBox[3] / 64;
  const renderLayer = (extra: number) =>
    paths.map((d) => <path key={d} d={d} strokeWidth={strokeWidth + extra * 2 * u} />);
  const hairline = hairlineClass(color);
  return (
    <svg className="editor-cutout" viewBox={viewBox.join(" ")} aria-hidden="true" style={style}>
      <g className="editor-ring">{renderLayer(6.5)}</g>
      <g className="editor-gap">{renderLayer(3.5)}</g>
      {hairline && (
        <g className={hairline} fill="none">
          {renderLayer(1.4)}
        </g>
      )}
      {paths.map((d) => (
        <path
          key={d}
          d={d}
          fillRule="evenodd"
          fill={strokeWidth ? "none" : color}
          stroke={strokeWidth ? color : undefined}
          strokeWidth={strokeWidth || undefined}
        />
      ))}
      {children}
    </svg>
  );
}

export const pickerHexFor = (design: Design, target: PaintTarget) =>
  toPickerHex(targetColor(design, target));

/** The front plate and the outline beneath it. */
function FrontPlate({ design, body }: { design: Design; body: string }) {
  const { outline, front } = getBodyDrawing(body);
  const edgeColor = pickerHexFor(design, "bodyOutline");
  return (
    <>
      <path d={outline} fill={edgeColor} />
      <PaintedPath d={front} hex={pickerHexFor(design, "bodyFront")} colorBelow={edgeColor} />
    </>
  );
}

/** The neck over the body, with the three bezels of the control plate. */
function NeckOnBody({
  design,
  top,
  isDetached,
}: {
  design: Design;
  top: number;
  isDetached: boolean;
}) {
  const neckColor = pickerHexFor(design, "neckFront");
  const controlPlate = pickerHexFor(design, "controlPlate");
  const front = pickerHexFor(design, "bodyFront");
  const strumBar = getStrumBarColor(design);
  const bezelColor = pickerHexFor(design, "strumBarBezel");
  return (
    <>
      <PaintedPath d={roundedRectPath(-19, top, 38, -84 - top, 2)} hex={neckColor} />
      <PaintedPath
        d={roundedRectPath(-19, -85, 38, 171, 2)}
        hex={controlPlate}
        colorBelow={isDetached ? undefined : front}
      />
      <PaintedPath
        d={roundedRectPath(-14, -72, 28, 25, 7)}
        hex={pickerHexFor(design, "joystickBezel")}
        colorBelow={controlPlate}
      />
      <PaintedPath
        d={roundedRectPath(-14, -42, 28, 84, 6)}
        hex={bezelColor}
        colorBelow={controlPlate}
      />
      <PaintedPath d={roundedRectPath(-6, -33, 12, 66, 2)} hex={strumBar} colorBelow={bezelColor} />
      <PaintedPath
        d={roundedRectPath(-14, 47, 28, 32, 7)}
        hex={pickerHexFor(design, "buttonBezel")}
        colorBelow={controlPlate}
      />
    </>
  );
}

/** The whole body in the user's colors. The whammy is a separate piece so it can rock. */
export function LiveBody({ design, body }: { design: Design; body: BodyId }) {
  const isHollow = design.fill === "hollow";
  const drawing = bodyDrawingId(design, body);
  return (
    <Cutout
      shape={{ viewBox: getBodyBounds(drawing), ...bodyBaseShape(drawing, isHollow) }}
      color={pickerHexFor(design, "bodyOutline")}
    >
      {isHollow ? (
        <NeckSleeves design={design} body={drawing} />
      ) : (
        <FrontPlate design={design} body={drawing} />
      )}
      <NeckOnBody design={design} top={getBodyBounds(drawing)[1]} isDetached={isHollow} />
      {design.whammy && <Whammy design={design} body={body} />}
    </Cutout>
  );
}

/** The inside of the sleeves; their edges already come from the body's stroke. */
function NeckSleeves({ design, body }: { design: Design; body: string }) {
  return bodyBaseShape(body, true)
    .paths.slice(1)
    .map((d) => <path key={d} d={d} fill={pickerHexFor(design, "bodyOutline")} />);
}

function Whammy({ design, body }: { design: Design; body: BodyId }) {
  const bezelColor = pickerHexFor(design, "whammyBezel");
  const whammyArm = pickerHexFor(design, "controls");
  return (
    <g transform={whammyTransform(body)}>
      <PaintedPath
        d={roundedRectPath(-16, -19, 32, 53, 7)}
        hex={bezelColor}
        colorBelow={pickerHexFor(design, "bodyFront")}
      />
      {/* All the same color: the dark slot is what reveals the whammy. */}
      {bezelColor === pickerHexFor(design, "bodyFront") && (
        <path d={roundedRectPath(-10, -13, 20, 41, 4)} fill={seamColor(bezelColor)} />
      )}
      <path
        className="editor-whammy"
        d={roundedRectPath(-7, -48, 14, 66, 4)}
        fill={whammyArm}
        stroke={whammyArm === bezelColor ? seamColor(whammyArm) : bezelColor}
        strokeWidth="4"
      />
    </g>
  );
}

/** The five frets on the neck, each in the color it will have. */
function LiveFrets({ colors, light }: { colors: readonly string[]; light?: boolean }) {
  const paths = colors.map((_, i) => roundedRectPath(i * 38, 0, 32, 42, 8));
  return (
    <Cutout shape={{ viewBox: [-4, -7, 192, 56], paths }} color="#8d929a">
      {colors.map((hex, i) => (
        <g key={i} className="editor-live-fret" style={{ "--i": i } as CSSProperties}>
          <path d={paths[i]} fill={hex} className={hairlineClass(hex)} strokeWidth="2.5" />
          {light && (
            <path d={roundedRectPath(i * 38 + 8, 9, 16, 24, 6)} fill="#ffffff" opacity="0.72" />
          )}
        </g>
      ))}
    </Cutout>
  );
}

/** Any part, in its current color. */
export function LivePart({ group, design }: { group: PartGroup; design: Design }) {
  if (group === "frets")
    return (
      <LiveFrets colors={getFretColors(design)} light={design.frets === "led" && design.ledLit} />
    );
  const shape = shapeFor(group, design);
  const hex = group === "strumBar" ? getStrumBarColor(design) : pickerHexFor(design, group);
  return (
    <Cutout shape={shape} color={hex} letter={getNameInitial(design)}>
      {shape?.neighbor && (
        <path className="editor-neighbor" d={shape.neighbor} fillRule="evenodd" />
      )}
      {shape?.relief && (
        <path
          d={shape.relief}
          fill="none"
          stroke={seamColor(hex)}
          strokeWidth="1.25"
          vectorEffect="non-scaling-stroke"
        />
      )}
    </Cutout>
  );
}

export const getNameInitial = (design: Design) =>
  [...design.engravedName.trim()][0]?.toUpperCase() ?? "A";

/** The chosen headstock, joined to the neck, or the full neck, closed by the cap. */
export function LiveHeadstock({
  headstock,
  design,
}: {
  headstock: HeadstockId | null;
  design: Design;
}) {
  const hex = pickerHexFor(design, "headstockFront");
  const capColor = pickerHexFor(design, "tuners");
  const neckColor = pickerHexFor(design, "neckFront");
  if (!headstock) {
    // The same neck as the others, seen further down: the cap and the first frets.
    const [x, , width, height] = HEADSTOCK_BOUNDS;
    return (
      <Cutout
        shape={{
          viewBox: [x, -426, width, height],
          paths: [roundedRectPath(-19, -391, 38, 129, 2)],
        }}
        color={neckColor}
      >
        {getFretColors(design)
          .slice(0, 4)
          .map((c, i) => (
            <PaintedPath
              key={i}
              d={roundedRectPath(-13, -372 + i * 26, 26, 21, 5)}
              hex={c}
              colorBelow={neckColor}
            />
          ))}
        <PaintedPath
          className="editor-cap"
          d={roundedRectPath(-19, -400, 38, 10, 2)}
          hex={capColor}
        />
      </Cutout>
    );
  }
  const drawing = getHeadstockDrawing(headstock).outline;
  return (
    <Cutout
      shape={{ viewBox: HEADSTOCK_BOUNDS, paths: [roundedRectPath(-19, -400, 38, 24, 2)] }}
      color={neckColor}
    >
      <g className="editor-joint">
        <PaintedPath d={drawing} hex={hex} />
        <PaintedPath d={tunersPath(headstock, 6.5)} hex={capColor} colorBelow={hex} />
      </g>
      <PaintedPath d={NECK_CAP_PATH} hex={capColor} />
    </Cutout>
  );
}
