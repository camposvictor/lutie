import { t } from "../design/language";
import { useEffect, type CSSProperties } from "react";
import { COLORS, getColorName, toPickerHex } from "../design/catalog/index";
import type { PartGroup } from "../design";
import { isFullCustomization, useDesign } from "../state/index";
import { announce } from "./notifications";
import { getSelectedColor, getContrastingInk } from "../design/visibleParts";
import { getNameInitial, Cutout, hairlineClass } from "./shapes";
import { isBaseColor, paintTarget, targetLabel, type PaintTarget } from "./editorLogic";

const getSwatchStyle = (hex: string) =>
  ({ "--swatch-color": hex, "--swatch-ink": getContrastingInk(hex) }) as CSSProperties;

/** A part's colors: the guitar's two or, in the full customization, the whole palette. */
export function PartSwatches({
  part,
  onPreviewColor,
}: {
  part: PartGroup;
  onPreviewColor: (color: string | null) => void;
}) {
  return isFullCustomization() ? (
    <Swatches target={part} onPreviewColor={onPreviewColor} />
  ) : (
    <TwoColors part={part} />
  );
}

function TwoColors({ part }: { part: PartGroup }) {
  const design = useDesign((e) => e.design);
  const current = getSelectedColor(design, part);
  const letter = part === "engravedName" ? getNameInitial(design) : null;
  return (
    <div
      className="editor-two-colors"
      role="group"
      aria-label={t("Cor de: {part}", { part: targetLabel(part) })}
    >
      {(["primary", "secondary"] as const).map((role) => {
        const color = design[role];
        const hex = toPickerHex(color);
        return (
          <button
            key={role}
            type="button"
            className="editor-option"
            aria-pressed={color === current}
            onClick={() => {
              paintTarget(part, color);
              announce(`${targetLabel(part)}: ${getColorName(color)}`);
            }}
          >
            {letter ? (
              <Cutout shape={null} color={hex} letter={letter} />
            ) : (
              <i className={hairlineClass(hex)} style={getSwatchStyle(hex)} />
            )}
            <span>
              {getColorName(color)}{" "}
              <small>{role === "primary" ? t("cor principal") : t("cor dos detalhes")}</small>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** The palette's 15 colors. For the name, each color is the user's own initial. */
export function Swatches({
  target,
  onPreviewColor,
}: {
  target: PaintTarget;
  onPreviewColor: (color: string | null) => void;
}) {
  const design = useDesign((e) => e.design);
  const current = isBaseColor(target) ? design[target] : getSelectedColor(design, target);
  const letter = target === "engravedName" ? getNameInitial(design) : null;
  const selectedIndex = COLORS.findIndex((c) => c.id === current);
  // The title preview must not linger once the palette is gone.
  useEffect(() => () => onPreviewColor(null), [onPreviewColor]);
  return (
    <div
      className="editor-swatches"
      role="group"
      aria-label={t("Cor de: {part}", { part: targetLabel(target) })}
      data-letters={letter ? true : undefined}
      onPointerLeave={() => onPreviewColor(null)}
    >
      {/* A single marker that slides to the chosen color. */}
      <span
        className="editor-swatch-marker"
        aria-hidden="true"
        hidden={selectedIndex < 0}
        style={
          {
            "--selected-index": selectedIndex,
            "--selected-column": selectedIndex % 8,
            "--selected-row": Math.floor(selectedIndex / 8),
          } as CSSProperties
        }
      />
      {COLORS.map((c) => (
        <button
          key={c.id}
          type="button"
          className="editor-swatch"
          style={getSwatchStyle(c.picker)}
          aria-label={getColorName(c.id)}
          title={getColorName(c.id)}
          aria-pressed={c.id === current}
          onPointerEnter={(e) => e.pointerType === "mouse" && onPreviewColor(c.id)}
          onFocus={(e) => e.currentTarget.matches(":focus-visible") && onPreviewColor(c.id)}
          onBlur={() => onPreviewColor(null)}
          onClick={() => {
            paintTarget(target, c.id);
            announce(`${targetLabel(target)}: ${getColorName(c.id)}`);
          }}
        >
          {letter ? <Cutout shape={null} color={c.picker} letter={letter} /> : <i />}
        </button>
      ))}
    </div>
  );
}
