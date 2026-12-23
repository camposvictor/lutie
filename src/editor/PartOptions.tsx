import { t } from "../design/language";
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { toPickerHex, getColorName } from "../design/catalog/index";
import { getPartsWithOwnColor, type PartGroup } from "../design";
import { isFullCustomization, useDesign } from "../state/index";
import { withScene } from "./sceneClient";
import { announce } from "./notifications";
import { getVisibleGroups } from "../design/visibleParts";
import { Icon } from "./drawings";
import { LivePart } from "./shapes";
import {
  originalColorRole,
  BASE_COLOR_NAMES,
  targetLabel,
  prefersReducedMotion,
  useRecolorNotice,
  resetToTwoColors,
  hasThirdColor,
} from "./editorLogic";
import { PartSwatches } from "./Swatches";

const highlight = (group: PartGroup | null) => withScene((c) => c.highlight(group));

interface Placement {
  x: number;
  y: number;
  scale: number;
}
/** Where each drawing was on the view that just left. */
let lastExit: { at: number; placements: Map<string, Placement> } = { at: 0, placements: new Map() };

function measurePlacement(drawing: SVGSVGElement): Placement {
  const { left, top, width, height } = drawing.getBoundingClientRect();
  const { width: l, height: a } = drawing.viewBox.baseVal;
  return { x: left + width / 2, y: top + height / 2, scale: Math.min(width / l, height / a) };
}

/**
 * The drawing is the same object in the list and in the open part: `arrivingPart` starts from where
 * it was, and this view's placements are kept for the next one.
 */
function usePartTransition(
  container: RefObject<HTMLElement | null>,
  arrivingPart: PartGroup | null,
) {
  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    const drawing = (g: string) =>
      root.querySelector<SVGSVGElement>(`[data-part="${g}"] > .editor-cutout`);
    const target = arrivingPart && drawing(arrivingPart);
    const from =
      arrivingPart &&
      performance.now() - lastExit.at < 200 &&
      lastExit.placements.get(arrivingPart);
    let flight: Animation | undefined;
    if (target && from && !prefersReducedMotion()) {
      const to = measurePlacement(target);
      flight = target.animate(
        [
          {
            transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${from.scale / to.scale})`,
          },
          { transform: "none" },
        ],
        { duration: 280, easing: "cubic-bezier(0.22, 0.8, 0.24, 1)" },
      );
    }
    return () => {
      const placements = new Map<string, Placement>();
      for (const el of root.querySelectorAll<HTMLElement>("[data-part]")) {
        const svg = el.querySelector<SVGSVGElement>(":scope > .editor-cutout");
        if (svg) placements.set(el.dataset.part!, measurePlacement(svg));
      }
      lastExit = { at: performance.now(), placements };
      flight?.cancel();
    };
    // Only on arrival and on exit.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

interface PartListProps {
  /** Part under the mouse in 3D. */
  hoveredPart: PartGroup | null;
  /** Where the user came back from: keyboard focus continues there. */
  previous: PartGroup | null;
  onOpen: (group: PartGroup) => void;
}

/** The guitar taken apart. Each drawing and its 3D part highlight each other. */
export function PartList({ hoveredPart, previous, onOpen }: PartListProps) {
  const design = useDesign((e) => e.design);
  const container = useRef<HTMLDivElement>(null);
  const customColoredParts = getPartsWithOwnColor(design);
  usePartTransition(container, previous);
  useEffect(() => {
    if (previous)
      container.current
        ?.querySelector<HTMLElement>(`[data-part="${previous}"]`)
        ?.focus({ preventScroll: true });
    return () => highlight(null);
    // Only on arriving at the list.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <>
      <div
        className="editor-part-list"
        role="group"
        aria-label={t("Peças da guitarra")}
        data-returned={previous ? true : undefined}
        ref={container}
      >
        {getVisibleGroups(design).map((g) => (
          <button
            key={g}
            type="button"
            className="editor-part"
            data-part={g}
            data-hovered={g === hoveredPart || undefined}
            data-custom-color={customColoredParts.includes(g) || undefined}
            onClick={() => onOpen(g)}
            onPointerEnter={(e) => e.pointerType === "mouse" && highlight(g)}
            onPointerLeave={() => highlight(null)}
            onFocus={(e) => e.currentTarget.matches(":focus-visible") && highlight(g)}
            onBlur={() => highlight(null)}
          >
            <LivePart group={g} design={design} />
            <span>
              {targetLabel(g)}
              {customColoredParts.includes(g) && (
                <span className="editor-sr-only">
                  {hasThirdColor(design, g) ? `, ${t("cor própria")}` : `, ${t("cor trocada")}`}
                </span>
              )}
            </span>
          </button>
        ))}
      </div>
      <CustomColorNotice />
    </>
  );
}

interface PartDetailProps {
  part: PartGroup;
  onBack: () => void;
  onPreviewColor: (color: string | null) => void;
}

export function PartDetail({ part, onBack, onPreviewColor }: PartDetailProps) {
  const design = useDesign((e) => e.design);
  const sourceRole = originalColorRole(design, part);
  const backButton = useRef<HTMLButtonElement>(null);
  const container = useRef<HTMLDivElement>(null);
  usePartTransition(container, part);
  // Anyone who opened the part with the keyboard stays inside the options.
  useEffect(() => backButton.current?.focus({ preventScroll: true }), []);
  return (
    <>
      <div className="editor-options-header" ref={container}>
        <div className="editor-open-part" data-part={part}>
          <LivePart group={part} design={design} />
          <button type="button" className="editor-back-to-parts" ref={backButton} onClick={onBack}>
            <Icon name="back" />
            {t("Todas as peças")}
          </button>
        </div>
        {/* With only two colors to pick from, the palette already offers the way back. */}
        {sourceRole && isFullCustomization() && (
          <p className="editor-custom-color-notice">
            <button
              type="button"
              className="editor-link-button"
              onClick={() => {
                const color = design[sourceRole];
                useDesign.getState().paint(part, null);
                announce(`${targetLabel(part)}: ${getColorName(color)}`);
                backButton.current?.focus();
              }}
            >
              <i style={{ background: toPickerHex(design[sourceRole]) }} />
              {t("Usar {color}", { color: t(BASE_COLOR_NAMES[sourceRole]) })}
            </button>
          </p>
        )}
      </div>
      <PartSwatches part={part} onPreviewColor={onPreviewColor} />
    </>
  );
}

/**
 * How many parts depart from their original color, and how to go back. When someone has just replaced
 * them, the same line says what happened and undoes it.
 */
export function CustomColorNotice() {
  const design = useDesign((e) => e.design);
  const text = useRecolorNotice((e) => e.text);
  const parts = getPartsWithOwnColor(design);
  if (!text && parts.length === 0) return null;
  const n = parts.length;
  const hasThird = parts.some((g) => hasThirdColor(design, g));
  const getCount = () => {
    if (n === 1) return hasThird ? t("1 peça com cor própria.") : t("1 peça com a cor trocada.");
    return hasThird
      ? t("{n} peças com cor própria.", { n })
      : t("{n} peças com a cor trocada.", { n });
  };
  return (
    <p className="editor-custom-color-notice" data-notice={text ? true : undefined}>
      <span role="status">{text ?? getCount()}</span>
      <button
        type="button"
        className="editor-link-button"
        onClick={(e) => {
          // The second click of a double click must not undo the first.
          if (e.detail > 1) return;
          if (text) useDesign.getState().undo();
          else resetToTwoColors();
        }}
      >
        {text ? t("Desfazer") : t("Voltar às cores de origem")}
      </button>
    </p>
  );
}
