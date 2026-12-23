/** Body and Headstock: shape choices. */
import { t, type Message } from "../design/language";
import { useState, type ReactNode } from "react";
import { BODIES, HEADSTOCKS, formatReais, getShortName } from "../design/catalog/index";
import { useHasHollowModel } from "../models/availability";
import type { BodyFill, Design, GuitarSize } from "../design";
import { useDesign, useShop } from "../state/index";
import { LiveBody, LiveHeadstock } from "./shapes";
import "./models.css";

interface ChoiceGroupProps<Id> {
  className: string;
  label: string;
  options: readonly { id: Id; name: string; shortName?: string }[];
  current: Id;
  renderDrawing: (id: Id) => ReactNode;
  onSelect: (id: Id) => void;
}

function ChoiceGroup<Id extends string | null>(props: ChoiceGroupProps<Id>) {
  const { className, label, options, current, renderDrawing, onSelect } = props;
  /** Only the option just chosen moves, not the current one when the step opens. */
  const [recentId, setRecentId] = useState<Id>();
  return (
    <div className={className} role="group" aria-label={label}>
      {options.map(({ id, name, shortName }) => (
        <button
          key={id ?? "none"}
          type="button"
          className="editor-option editor-model"
          aria-pressed={id === current}
          data-recent={(id === recentId && id === current) || undefined}
          onClick={() => {
            if (id === current) return;
            setRecentId(id);
            onSelect(id);
          }}
        >
          {renderDrawing(id)}
          <span>{getShortName({ name, shortName })}</span>
        </button>
      ))}
    </div>
  );
}

interface Props {
  onShapeChange: () => void;
}

export function BodyOptions({ onShapeChange }: Props) {
  const design = useDesign((e) => e.design);
  const update = useDesign((e) => e.update);
  return (
    <>
      <BodyKindOptions onShapeChange={onShapeChange} />
      <ChoiceGroup
        className="editor-row editor-bodies"
        label={t("Formato do corpo")}
        options={BODIES}
        current={design.body}
        renderDrawing={(body) => <LiveBody body={body} design={design} />}
        onSelect={(body) => {
          onShapeChange();
          update({ body });
        }}
      />
    </>
  );
}

const SIZES: readonly { id: GuitarSize; name: Message; neck: Message }[] = [
  { id: "guitar", name: "Guitarra", neck: "braço longo" },
  { id: "cavaquinho", name: "Cavaquinho", neck: "braço curto" },
];

/** Guitar or cavaquinho and, below it, solid or hollow body. */
export function BodyKindOptions(props: Props) {
  return (
    <div className="editor-body-kind">
      <SizeOptions {...props} />
      <FillOptions />
    </div>
  );
}

/** With a long or a short neck. */
function SizeOptions({ onShapeChange }: Props) {
  const prices = useShop((s) => s.prices);
  const size = useDesign((e) => e.design.size);
  const update = useDesign((e) => e.update);
  return (
    <div className="editor-sizes" role="group" aria-label={t("Tamanho")}>
      {SIZES.map(({ id, name, neck }) => (
        <button
          key={id}
          type="button"
          className="editor-option"
          aria-pressed={id === size}
          onClick={() => {
            if (id === size) return;
            onShapeChange();
            update({ size: id });
          }}
        >
          <svg viewBox="0 0 40 14" aria-hidden="true" focusable="false">
            <path d={id === "guitar" ? "M12 7H36" : "M12 7H25"} />
            <circle cx="7.5" cy="7" r="5.5" />
          </svg>
          <span>
            {t(name)}{" "}
            <small>
              {prices
                ? formatReais(id === "guitar" ? prices.base : prices.cavaquinho.base)
                : t(neck)}
            </small>
          </span>
        </button>
      ))}
    </div>
  );
}

const FILLS: readonly { id: BodyFill; name: Message }[] = [
  { id: "solid", name: "sólido" },
  { id: "hollow", name: "vazado" },
];

/** The chosen body, drawn as each kind would leave it. */
const withFill = (design: Design, fill: BodyFill): Design => ({
  ...design,
  fill,
  whammy: design.size === "guitar" && fill === "solid",
});

/** On the guitar, solid includes the whammy bar and hollow has none; the cavaquinho never has it. */
function FillOptions() {
  const design = useDesign((e) => e.design);
  const { size, body, fill } = design;
  const update = useDesign((e) => e.update);
  const hasHollowModel = useHasHollowModel(body);
  const prices = useShop((s) => s.prices);
  const getNote = (id: BodyFill): string | null => {
    if (id === "hollow" && !hasHollowModel) return t("o 3D ainda mostra sólido");
    if (!prices) return null;
    if (id === "hollow") return t("incluso");
    return `+ ${formatReais(size === "guitar" ? prices.extras.whammy : prices.cavaquinho.solid)}`;
  };
  return (
    <div className="editor-fills" role="group" aria-label={t("Tipo de corpo")}>
      {FILLS.map(({ id, name }) => (
        <button
          key={id}
          type="button"
          className="editor-option editor-fill"
          aria-pressed={id === fill}
          onClick={() => update({ fill: id })}
        >
          <LiveBody body={body} design={withFill(design, id)} />
          <span>
            <span className="editor-sr-only">{t("Corpo")} </span>
            <b>{t(name)}</b> {getNote(id) && <small>{getNote(id)}</small>}
          </span>
        </button>
      ))}
    </div>
  );
}

export function HeadstockOptions({ onShapeChange }: Props) {
  const design = useDesign((e) => e.design);
  const update = useDesign((e) => e.update);
  return (
    <ChoiceGroup
      className="editor-row editor-headstocks"
      label={t("Headstock")}
      options={[{ id: null, name: "Sem headstock" }, ...HEADSTOCKS]}
      current={design.headstock}
      renderDrawing={(headstock) => <LiveHeadstock headstock={headstock} design={design} />}
      onSelect={(headstock) => {
        onShapeChange();
        update({ headstock });
      }}
    />
  );
}
