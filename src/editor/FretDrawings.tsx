import type { CSSProperties } from "react";
import { toRgbChannels, NOTE_COLORS, SILVER_HEX, toPickerHex } from "../design/catalog/index";
import type { Design, FretMode } from "../design";
import { getContrastingInk } from "../design/visibleParts";
import { pickerHexFor, hairlineClass } from "./shapes";
import { roundedRectPath } from "./geometry";

/** Four units equal 1 px at the size the drawings are shown. */
const VIEW_BOX = "0 0 208 112";
const FRET_INDICES = [0, 1, 2, 3, 4] as const;
/** Height of each note on its lane: staggered, as if falling at different times. */
const NOTE_DROP_Y = [44, 14, 68, 28, 56] as const;

const turn = (i: number) => ({ "--i": i }) as CSSProperties;
const paint = (hex: string) => ({ fill: hex });

/** Colors that blend into each other need a hairline between them. */
const areSimilarColors = (a: string, b: string) => {
  const others = toRgbChannels(b);
  return toRgbChannels(a).reduce((sum, v, i) => sum + Math.abs(v - others[i]!), 0) < 90;
};

/** The user's neck: trim and frets in the same color, the one used for details. */
function MatchingFrets({ design }: { design: Design }) {
  const detailColor = toPickerHex(design.secondary);
  const neckColor = pickerHexFor(design, "neckFront");
  const plate = roundedRectPath(2, 8, 204, 96, 12);
  const hairline = hairlineClass(detailColor);
  const blendsIn =
    areSimilarColors(detailColor, neckColor) ||
    (!!hairline && hairline === hairlineClass(neckColor));
  return (
    <>
      <path d={plate} style={paint(detailColor)} />
      <path d="M2 21H206V91H2z" style={paint(neckColor)} />
      <path d={plate} fill="none" className={hairline ?? hairlineClass(neckColor)} />
      {FRET_INDICES.map((i) => (
        <path
          key={i}
          className="editor-fret-key"
          d={roundedRectPath(13 + i * 38, 31, 30, 50, 8)}
          style={{
            ...turn(i),
            ...paint(detailColor),
            stroke: blendsIn ? getContrastingInk(neckColor) : undefined,
          }}
          strokeOpacity="0.6"
        />
      ))}
    </>
  );
}

/** On a dark background, so the light shows. When off, the same drawing loses its color. */
function LitFrets({ isLit }: { isLit: boolean }) {
  return (
    <>
      <path
        d={roundedRectPath(2, 8, 204, 96, 12)}
        fill="#17191c"
        className="editor-hairline-on-dark"
      />
      {FRET_INDICES.map((i) => (
        <g key={i} className="editor-fret-key" style={turn(i)}>
          <path d={roundedRectPath(13 + i * 38, 31, 30, 50, 8)} fill={SILVER_HEX} opacity="0.5" />
          <g className="editor-fret-light" data-lit={isLit || undefined}>
            <path
              className="editor-fret-halo"
              d={roundedRectPath(8 + i * 38, 20, 40, 72, 14)}
              fill={NOTE_COLORS[i]}
            />
            <path d={roundedRectPath(13 + i * 38, 31, 30, 50, 8)} fill={NOTE_COLORS[i]} />
            <path d={roundedRectPath(20 + i * 38, 41, 16, 30, 6)} fill="#fff" opacity="0.8" />
          </g>
        </g>
      ))}
    </>
  );
}

/** The five notes falling, each on its own lane. */
function FallingNotes() {
  return FRET_INDICES.map((i) => {
    const hex = NOTE_COLORS[i];
    const y = NOTE_DROP_Y[i];
    return (
      <g key={i} className="editor-fret-key editor-fret-note" style={turn(i)}>
        <path d={roundedRectPath(21 + i * 39, 0, 14, y + 8, 4)} fill={hex} opacity="0.5" />
        <path
          d={roundedRectPath(9 + i * 39, y, 38, 42, 10)}
          fill={hex}
          className={hairlineClass(hex)}
        />
      </g>
    );
  });
}

/** Frets waiting for a color. Once chosen, it reaches them one by one. */
function CustomColorFrets({ hex }: { hex: string }) {
  return FRET_INDICES.map((i) => {
    const d = roundedRectPath(11 + i * 38, 25, 32, 62, 9);
    return (
      <g key={i} className="editor-fret-key" style={turn(i)}>
        <path d={d} className="editor-fret-slot" />
        <path
          d={d}
          className={`editor-fret-paint ${hairlineClass(hex) ?? ""}`}
          style={paint(hex)}
        />
      </g>
    );
  });
}

export function FretModeDrawing({ mode, design }: { mode: FretMode; design: Design }) {
  return (
    <svg className="editor-fret-drawing" data-mode={mode} viewBox={VIEW_BOX} aria-hidden="true">
      {mode === "secondary" && <MatchingFrets design={design} />}
      {mode === "led" && <LitFrets isLit={design.ledLit} />}
      {mode === "notes" && <FallingNotes />}
      {mode === "custom" && (
        <CustomColorFrets hex={toPickerHex(design.colors.frets ?? design.primary)} />
      )}
    </svg>
  );
}
