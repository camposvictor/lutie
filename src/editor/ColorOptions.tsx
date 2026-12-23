import { t } from "../design/language";
import { useId, useState, type ReactNode } from "react";
import { toPickerHex } from "../design/catalog/index";
import { type Design } from "../design";
import { useDesign } from "../state/index";
import { hairlineClass } from "./shapes";
import { bodyDrawingId, getBodyExtents, roundedRectPath } from "./geometry";
import type { BaseColor } from "./editorLogic";
import { CustomColorNotice } from "./PartOptions";
import { getBodyDrawing } from "./silhouettes";
import { Swatches } from "./Swatches";
import "./colors.css";

interface Props {
  base: BaseColor;
  onSelectBase: (base: BaseColor) => void;
  onPreviewColor: (color: string | null) => void;
}

const BASES = [
  { id: "primary", name: "Principal" },
  { id: "secondary", name: "Detalhes" },
] as const;

export function ColorOptions({ base, onSelectBase, onPreviewColor }: Props) {
  const design = useDesign((e) => e.design);
  return (
    <>
      <div className="editor-options-header">
        <div
          className="editor-targets"
          role="group"
          aria-label={t("O que pintar")}
          data-base-color={base}
        >
          {BASES.map(({ id, name }) => (
            <button
              key={id}
              type="button"
              className="editor-option editor-target"
              aria-pressed={id === base}
              onClick={() => onSelectBase(id)}
            >
              <BasePartsPreview base={id} design={design} />
              <span data-name={t(name)}>{t(name)}</span>
            </button>
          ))}
        </div>
        <CustomColorNotice />
      </div>
      <Swatches target={base} onPreviewColor={onPreviewColor} />
    </>
  );
}

const NECK_PATH = roundedRectPath(-24, -175, 48, 268, 4);
const STRUM_BAR_SLOT_PATH = roundedRectPath(-15, -48, 30, 96, 7);
const STRUM_BAR_BEZEL_PATH = roundedRectPath(-20, -52, 40, 104, 9);
const WHAMMY_BEZEL_PATH = roundedRectPath(38, 34, 36, 60, 9);

/** The user's own body: only what this base paints is in color; the rest stays grayed out. */
function BasePartsPreview({ base, design }: { base: BaseColor; design: Design }) {
  const body = bodyDrawingId(design, design.body);
  const { outline, front } = getBodyDrawing(body);
  // The drawing fills the box for any body, from the shortest to the longest.
  const extents = getBodyExtents(body);
  const halfWidth = Math.max(-extents.left, extents.right) + 16;
  const foot = extents.base + 16;
  const viewBox = `${-halfWidth} -178 ${2 * halfWidth} ${foot + 178}`;
  const isFilled = design.fill !== "hollow";
  const isPrimary = base === "primary";
  const renderPaint = (hex: string) => {
    const hairline = hairlineClass(hex);
    if (isPrimary)
      return (
        <g fill={hex} fillRule="evenodd" className={hairline}>
          {isFilled && <path d={front} />}
          <path d={NECK_PATH} />
          {/* Covers the hairline between the front and the neck, which share a color. */}
          {isFilled && hairline && <path d={roundedRectPath(-28, 0, 56, 90, 0)} stroke="none" />}
        </g>
      );
    return (
      <>
        {hairline && (
          <path d={outline} fill="none" className={`${hairline} editor-hairline-wide`} />
        )}
        <path d={outline} fill="none" stroke={hex} strokeWidth="24" />
        <g fill={hex} className={hairline}>
          <path d={STRUM_BAR_BEZEL_PATH} />
          {design.whammy && <path d={WHAMMY_BEZEL_PATH} />}
        </g>
      </>
    );
  };
  return (
    <svg className="editor-base-preview" viewBox={viewBox} aria-hidden="true" focusable="false">
      <g className="editor-unpainted">
        {isPrimary ? (
          <path d={outline} fill="none" stroke="currentColor" strokeWidth="24" />
        ) : (
          <>
            {isFilled && <path d={front} fill="currentColor" />}
            <path d={roundedRectPath(-24, -175, 48, 120, 4)} fill="currentColor" />
          </>
        )}
      </g>
      <g className="editor-painted">
        <RisingPaint color={design[base]} renderPaint={renderPaint} />
      </g>
      {isPrimary && <path d={STRUM_BAR_SLOT_PATH} className="editor-strum-bar-gap" />}
    </svg>
  );
}

/** The new color rises over the old one, like paint filling the drawing. */
function RisingPaint({
  color,
  renderPaint,
}: {
  color: string;
  renderPaint: (hex: string) => ReactNode;
}) {
  const id = useId();
  const [swap, setSwap] = useState({ from: color, to: color, turn: 0 });
  if (swap.to !== color) {
    // Dragging in the custom color picker changes the color every frame: then it just follows.
    const from = color.startsWith("#") ? color : swap.to;
    setSwap({ from, to: color, turn: swap.turn + 1 });
  }
  const { from, to, turn } = swap;
  if (from === to) return renderPaint(toPickerHex(to));
  return (
    <>
      {renderPaint(toPickerHex(from))}
      <clipPath id={id}>
        <path
          key={turn}
          className="editor-rising-paint"
          d="M-190-200Q-95-240 0-200T190-200V260H-190z"
        />
      </clipPath>
      <g clipPath={`url(#${id})`}>{renderPaint(toPickerHex(to))}</g>
    </>
  );
}
