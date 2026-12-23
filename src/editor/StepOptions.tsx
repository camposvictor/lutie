import { t } from "../design/language";
import { type PartGroup } from "../design";
import { useDesign } from "../state/index";
import { FretOptions } from "./FretOptions";
import { ColorOptions } from "./ColorOptions";
import type { BaseColor, Step } from "./editorLogic";
import { BodyOptions, HeadstockOptions } from "./ModelOptions";
import { PartList, PartDetail } from "./PartOptions";
import { PartSwatches } from "./Swatches";

interface StepOptionsProps {
  step: Step;
  base: BaseColor;
  part: PartGroup | null;
  previous: PartGroup | null;
  hoveredPart: PartGroup | null;
  onSelectBase: (base: BaseColor) => void;
  onOpenPart: (part: PartGroup | null) => void;
  /** Color under the mouse: the title shows its name before the click. */
  onPreviewColor: (color: string | null) => void;
  onShapeChange: () => void;
}

export function StepOptions(props: StepOptionsProps) {
  const { step, part, onPreviewColor } = props;
  switch (step) {
    case "body":
      return <BodyOptions {...props} />;
    case "headstock":
      return <HeadstockOptions {...props} />;
    case "colors":
      return <ColorOptions {...props} />;
    case "parts":
      return part ? (
        <PartDetail
          key={part}
          part={part}
          onBack={() => props.onOpenPart(null)}
          onPreviewColor={onPreviewColor}
        />
      ) : (
        <PartList
          hoveredPart={props.hoveredPart}
          previous={props.previous}
          onOpen={props.onOpenPart}
        />
      );
    case "frets":
      return <FretOptions onPreviewColor={onPreviewColor} />;
    case "engravedName":
      return <NameOptions {...props} />;
  }
}

function NameOptions({ onPreviewColor, onShapeChange }: StepOptionsProps) {
  const isShort = useDesign((e) => e.design.size === "cavaquinho");
  const update = useDesign((e) => e.update);
  if (!isShort) return <PartSwatches part="engravedName" onPreviewColor={onPreviewColor} />;
  return (
    <button
      type="button"
      className="editor-button editor-flip-guitar"
      onClick={() => {
        onShapeChange();
        update({ size: "guitar" });
      }}
    >
      {t("Mudar para guitarra")}
    </button>
  );
}
