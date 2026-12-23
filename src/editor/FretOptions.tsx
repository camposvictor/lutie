import { t, type Message } from "../design/language";
import { useState } from "react";
import { NOTE_COLORS, toPickerHex, getColorName, formatReais } from "../design/catalog/index";
import { type Design, type FretMode } from "../design";
import type { PriceTable } from "../design/shop";
import { isFullCustomization, useDesign, useShop } from "../state/index";
import { FretModeDrawing } from "./FretDrawings";
import { formatColorFee, hasThirdColor } from "./editorLogic";
import { Swatches } from "./Swatches";
import "./frets.css";

interface Props {
  onPreviewColor: (color: string | null) => void;
}

interface FretModeOption {
  id: FretMode;
  name: Message;
  price: (prices: PriceTable) => string;
  help: Message;
}

const OWN_COLOR: FretModeOption = {
  id: "custom",
  name: "Outra cor",
  price: formatColorFee,
  help: "Uma cor só para os cinco botões.",
};

const FRET_MODES: readonly FretModeOption[] = [
  {
    id: "secondary",
    name: "Como os detalhes",
    price: () => t("incluso"),
    help: "Os cinco botões seguem a cor dos detalhes.",
  },
  {
    id: "led",
    name: "Com LED",
    price: ({ extras }) => `+ ${formatReais(extras.led)}`,
    help: "Botões e palheta com luz por dentro.",
  },
  {
    id: "notes",
    name: "Cores do jogo",
    price: () => t("a consultar"),
    help: "Verde, vermelho, amarelo, azul e laranja, como as notas na tela.",
  },
];

const PRIMARY_COLOR: FretModeOption = {
  id: "custom",
  name: "Como a principal",
  price: () => t("incluso"),
  help: "Os cinco botões seguem a cor principal.",
};

const getFretModes = (): readonly FretModeOption[] => [
  ...FRET_MODES,
  isFullCustomization() ? OWN_COLOR : PRIMARY_COLOR,
];

/** A shared link may bring frets in a third color, which outside the full customization is not offered. */
export const getFretMode = (design: Design): FretModeOption =>
  design.frets === "custom" && hasThirdColor(design, "frets")
    ? OWN_COLOR
    : getFretModes().find((m) => m.id === design.frets)!;

const NOTE_COLOR_NAMES = ["Verde", "Vermelho", "Amarelo", "Azul", "Laranja"] as const;

/**
 * The four options never move: everything that changes with the choice stays in the area below,
 * which has a fixed height and is never empty.
 */
export function FretOptions({ onPreviewColor }: Props) {
  const design = useDesign((e) => e.design);
  const prices = useShop((s) => s.prices);
  const { update, paint } = useDesign.getState();
  /** Only a tap animates the option; opening the step or undoing does not. */
  const [tappedMode, setTappedMode] = useState<FretMode | null>(null);
  const selectMode = (mode: FretMode) => {
    const isThird = mode === "custom" && hasThirdColor(design, "frets");
    if (mode === design.frets && (isFullCustomization() || !isThird)) return;
    setTappedMode(mode);
    if (mode === "custom")
      paint("frets", (isFullCustomization() && design.colors.frets) || design.primary);
    else update({ frets: mode });
  };
  return (
    <>
      <div className="editor-fret-modes" role="group" aria-label={t("Botões do braço")}>
        {getFretModes().map((m) => {
          const isCurrent = m === getFretMode(design);
          return (
            <button
              key={m.id}
              type="button"
              className="editor-option editor-model"
              aria-pressed={isCurrent}
              data-tapped={(isCurrent && tappedMode === m.id) || undefined}
              onClick={() => selectMode(m.id)}
            >
              <FretModeDrawing mode={m.id} design={design} />
              <span className="editor-fret-name" data-name={t(m.name)}>
                {t(m.name)}
                {prices && <small>{m.price(prices)}</small>}
              </span>
            </button>
          );
        })}
      </div>
      <div className="editor-fret-panel">
        <div
          className="editor-fret-content"
          key={design.frets}
          data-entering={tappedMode ? true : undefined}
        >
          <FretModeContent design={design} onPreviewColor={onPreviewColor} />
        </div>
      </div>
    </>
  );
}

function FretModeContent({ design, onPreviewColor }: Props & { design: Design }) {
  switch (design.frets) {
    case "secondary":
      return <FretColor color={design.secondary} source={t("cor dos detalhes")} />;
    case "led":
      return (
        <button
          type="button"
          role="switch"
          className="editor-fret-switch"
          aria-label={t("Luzes")}
          aria-checked={design.ledLit}
          onClick={() => useDesign.getState().update({ ledLit: !design.ledLit })}
        >
          <b>{t("Luzes")}</b>
          <i />
          <span>{design.ledLit ? t("acesas") : t("apagadas")}</span>
        </button>
      );
    case "notes":
      return (
        <ol className="editor-fret-notes">
          {NOTE_COLORS.map((hex, i) => (
            <li key={hex}>
              <i style={{ background: hex }} />
              {t(NOTE_COLOR_NAMES[i]!)}
            </li>
          ))}
        </ol>
      );
    case "custom":
      if (isFullCustomization()) return <Swatches target="frets" onPreviewColor={onPreviewColor} />;
      return (
        <FretColor
          color={design.colors.frets ?? design.primary}
          source={hasThirdColor(design, "frets") ? t("cor própria") : t("cor principal")}
        />
      );
  }
}

function FretColor({ color, source }: { color: string; source: string }) {
  return (
    <p className="editor-fret-inherited">
      <i style={{ background: toPickerHex(color) }} />
      <span>
        <b>{getColorName(color)}</b>
        <small>{source}</small>
      </span>
    </p>
  );
}
