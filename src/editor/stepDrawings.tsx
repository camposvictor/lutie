/**
 * The six drawings of the step bar. They all live in the same 36 by 28 box, where one unit is
 * about 1 px, and are pieces of the user's guitar. The moving pieces have a `step-` class; the
 * motion is in steps.css.
 */
import type { CSSProperties, ReactNode, SVGProps } from "react";
import { toRgbChannels } from "../design/catalog/index";
import { hasEngravedName, type Design } from "../design";
import { getStrumBarColor, getFretColors, getContrastingInk } from "../design/visibleParts";
import { pickerHexFor, hairlineClass, getNameInitial } from "./shapes";
import {
  bodyDrawingId,
  circlePath,
  getHeadstockExtents,
  getBodyExtents,
  roundedRectPath,
} from "./geometry";
import type { Step } from "./editorLogic";
import { getBodyDrawing, getHeadstockDrawing } from "./silhouettes";

const areSimilarColors = (a: string, b: string) => {
  const others = toRgbChannels(b);
  return toRgbChannels(a).every((v, i) => Math.abs(v - others[i]!) < 40);
};

interface PaintedPathProps extends SVGProps<SVGPathElement> {
  d: string;
  paint: string;
  /** Color underneath: if nearly the same, a hairline separates the two. */
  colorBelow?: string;
}

/**
 * A painted piece, with a hairline only when its color would vanish into the background or the
 * piece below.
 */
function PaintedPath({ d, paint, colorBelow, ...rest }: PaintedPathProps) {
  const blendsIn = colorBelow !== undefined && areSimilarColors(paint, colorBelow);
  return (
    <path
      d={d}
      fill={paint}
      fillRule="evenodd"
      className={colorBelow === undefined ? hairlineClass(paint) : undefined}
      stroke={blendsIn ? getContrastingInk(paint) : undefined}
      strokeOpacity={blendsIn ? 0.5 : undefined}
      {...rest}
    />
  );
}

/**
 * Thick outline of a shape, with the hairline outside it when the color vanishes into the
 * background.
 */
function EdgeStroke({ d, paint, width }: { d: string; paint: string; width: number }) {
  return (
    <>
      <path
        d={d}
        fill="none"
        className={hairlineClass(paint)}
        style={{ strokeWidth: width + 2.2 }}
      />
      <path d={d} fill="none" stroke={paint} style={{ strokeWidth: width }} />
    </>
  );
}

function BodyDrawing({ design }: { design: Design }) {
  const body = bodyDrawingId(design, design.body);
  const { outline, front } = getBodyDrawing(body);
  const isHollow = design.fill === "hollow";
  const { left: x, top: y, width: l, height: a } = getBodyExtents(body);
  const e = Math.min(34 / l, 25.5 / a);
  const neckColor = pickerHexFor(design, "neckFront");
  return (
    <g className="step-body">
      <g transform={`translate(${18 - (x + l / 2) * e} ${27.5 - (y + a) * e}) scale(${e})`}>
        <EdgeStroke
          d={outline}
          paint={pickerHexFor(design, "bodyOutline")}
          width={isHollow ? 2.6 : 1.8}
        />
        {!isHollow && (
          <PaintedPath
            d={front}
            paint={pickerHexFor(design, "bodyFront")}
            colorBelow={pickerHexFor(design, "bodyOutline")}
          />
        )}
        <PaintedPath
          d={roundedRectPath(-19, y - 2.6 / e, 38, 90 - y + 2.6 / e, 3)}
          paint={neckColor}
        />
        {!isHollow && <path d={roundedRectPath(-19, y + 8, 38, 82 - y, 3)} fill={neckColor} />}
        <PaintedPath
          d={roundedRectPath(-15, -42, 30, 84, 6)}
          paint={pickerHexFor(design, "strumBarBezel")}
          colorBelow={neckColor}
        />
      </g>
    </g>
  );
}

/** The headstock at the same tilt as the guitar on screen, coming out of the neck. */
function HeadstockDrawing({ design }: { design: Design }) {
  const headstock = design.headstock;
  const { top } = getHeadstockExtents(headstock ?? "stratocaster");
  const [bottom, e] = [-376, 0.225];
  const transform = `translate(18 14) rotate(70) scale(${e}) translate(0 ${-(top + bottom) / 2})`;
  const plate = pickerHexFor(design, "headstockFront");
  return (
    <>
      <g transform={transform}>
        <PaintedPath
          d={roundedRectPath(-19, -398, 38, 22, 3)}
          paint={pickerHexFor(design, "neckFront")}
        />
      </g>
      <g className="step-headstock">
        <g transform={transform}>
          {headstock ? (
            <>
              <PaintedPath d={getHeadstockDrawing(headstock).outline} paint={plate} />
              <PaintedPath
                d={roundedRectPath(-20, -401, 40, 11, 1)}
                paint={pickerHexFor(design, "tuners")}
              />
              {getHeadstockDrawing(headstock).tuners.map(([px, py]) => (
                <PaintedPath
                  key={`${px} ${py}`}
                  d={circlePath(px, py, 8)}
                  paint={pickerHexFor(design, "tuners")}
                  colorBelow={plate}
                />
              ))}
            </>
          ) : (
            <path
              d={getHeadstockDrawing("stratocaster").outline}
              fill="none"
              className="step-missing"
            />
          )}
        </g>
      </g>
    </>
  );
}

const DROP_PATH = "M0-13C3-8 8-3.500 8 2.500A8 8 0 0 1-8 2.500C-8-3.500-3-8 0-13z";

function ColorsDrawing({ design }: { design: Design }) {
  return (
    <>
      <g className="step-drop-2">
        <g transform="translate(25 17.500) scale(0.9)">
          <PaintedPath d={DROP_PATH} paint={pickerHexFor(design, "secondary")} />
        </g>
      </g>
      <g className="step-drop-1">
        <g transform="translate(12 16)">
          <PaintedPath d={DROP_PATH} paint={pickerHexFor(design, "primary")} />
        </g>
      </g>
    </>
  );
}

/** The three modules in the middle of the guitar, detached: strum bar, joystick and buttons. */
function PartsDrawing({ design }: { design: Design }) {
  const controls = pickerHexFor(design, "controls");
  return (
    <>
      <g className="step-part-1">
        <PaintedPath
          d={roundedRectPath(4, 1, 12, 26, 3)}
          paint={pickerHexFor(design, "strumBarBezel")}
        />
        <PaintedPath
          d={roundedRectPath(7.5, 4.5, 5, 19, 1)}
          paint={getStrumBarColor(design)}
          colorBelow={pickerHexFor(design, "strumBarBezel")}
        />
      </g>
      <g className="step-part-2">
        <PaintedPath
          d={roundedRectPath(19, 1, 13, 12, 3)}
          paint={pickerHexFor(design, "joystickBezel")}
        />
        <PaintedPath
          d={circlePath(25.5, 7, 4)}
          paint={controls}
          colorBelow={pickerHexFor(design, "joystickBezel")}
        />
      </g>
      <g className="step-part-3">
        <PaintedPath
          d={roundedRectPath(19, 15.5, 13, 11.5, 3)}
          paint={pickerHexFor(design, "buttonBezel")}
        />
        <PaintedPath
          d={circlePath(22.9, 19, 2.2) + circlePath(28, 23.5, 2.2)}
          paint={controls}
          colorBelow={pickerHexFor(design, "buttonBezel")}
        />
      </g>
    </>
  );
}

function FretsDrawing({ design }: { design: Design }) {
  const neckColor = pickerHexFor(design, "neckFront");
  return (
    <g transform="rotate(-20 18 14)">
      <PaintedPath d={roundedRectPath(0.5, 6.5, 35, 15, 2)} paint={neckColor} />
      {getFretColors(design).map((hex, i) => (
        <g key={i} className="step-fret" style={{ "--i": i } as CSSProperties}>
          <PaintedPath
            d={roundedRectPath(3 + i * 6.1, 9, 4.9, 10, 1.5)}
            paint={hex}
            colorBelow={neckColor}
          />
        </g>
      ))}
    </g>
  );
}

/** The initial printed on the neck; with no name, it is faded. */
function NameDrawing({ design }: { design: Design }) {
  const [neckColor, letterColor] = [
    pickerHexFor(design, "neckFront"),
    pickerHexFor(design, "engravedName"),
  ];
  const hasName = hasEngravedName(design);
  const isSame = areSimilarColors(letterColor, neckColor);
  return (
    <g transform="rotate(-20 18 14)">
      <PaintedPath d={roundedRectPath(2.5, 4, 31, 20, 2)} paint={neckColor} />
      <g className="step-letter">
        <text
          x="18"
          y="20.700"
          fill={letterColor}
          stroke={isSame ? getContrastingInk(neckColor) : undefined}
          opacity={hasName ? undefined : 0.45}
        >
          {getNameInitial(design)}
        </text>
      </g>
    </g>
  );
}

const STEP_DRAWINGS: Record<Step, (props: { design: Design }) => ReactNode> = {
  body: BodyDrawing,
  headstock: HeadstockDrawing,
  colors: ColorsDrawing,
  parts: PartsDrawing,
  frets: FretsDrawing,
  engravedName: NameDrawing,
};

export function StepDrawing({ step, design }: { step: Step; design: Design }) {
  const Drawing = STEP_DRAWINGS[step];
  return (
    <svg
      className="editor-cutout step-drawing"
      viewBox="0 0 36 28"
      aria-hidden="true"
      focusable="false"
    >
      <Drawing design={design} />
    </svg>
  );
}

/** What each drawing represents, as text: when it changes, the tab signals it. */
export function stepSignature(step: Step, design: Design): string {
  const { frets: fretsColor, engravedName: engravedNameColor, ...parts } = design.colors;
  switch (step) {
    case "body":
      return `${design.size} ${design.body} ${design.fill}`;
    case "headstock":
      return String(design.headstock);
    case "colors":
      return `${design.primary} ${design.secondary}`;
    case "parts":
      return JSON.stringify(Object.entries(parts).sort());
    case "frets":
      return `${design.frets} ${design.ledLit} ${fretsColor}`;
    case "engravedName":
      return `${hasEngravedName(design) && getNameInitial(design)} ${engravedNameColor}`;
  }
}
