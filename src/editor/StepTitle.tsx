import { t, translateName } from "../design/language";
import type { CSSProperties } from "react";
import {
  BODIES,
  HEADSTOCKS,
  toPickerHex,
  getColorName,
  getShortName,
  formatReais,
} from "../design/catalog/index";
import { ENGRAVED_NAME_MAX, hasEngravedName, type Design, type PartGroup } from "../design";
import { useDesign, useShop } from "../state/index";
import { describeColor } from "../design/visibleParts";
import type { PriceTable } from "../design/shop";
import { useHasMiniBody } from "../models/availability";
import { hairlineClass } from "./shapes";
import {
  targetColor,
  originalColorRole,
  hasThirdColor,
  BASE_COLOR_NAMES,
  formatColorFee,
  targetLabel,
  type BaseColor,
  type Step,
} from "./editorLogic";
import { findCurrentExample } from "./Examples";
import { getFretMode } from "./FretOptions";
import { BodyKindOptions } from "./ModelOptions";

interface Props {
  step: Step;
  base: BaseColor;
  part: PartGroup | null;
  isExamplesOpen: boolean;
  /** Color under the mouse. */
  previewedColor: string | null;
  onShapeChange: () => void;
}

const joinSentences = (...sentences: (string | false | null | undefined)[]) =>
  sentences.filter(Boolean).join(" ");

function getStepText(
  { step, base, part, isExamplesOpen, previewedColor }: Props,
  design: Design,
  hasMiniBody: boolean,
  prices: PriceTable | null,
) {
  if (isExamplesOpen)
    return {
      title: translateName(findCurrentExample(design)?.name ?? "Exemplos prontos"),
      help: t("Escolha um exemplo e mude o que quiser depois."),
    };
  const isShort = design.size === "cavaquinho";
  const previewedName = previewedColor && getColorName(previewedColor);
  switch (step) {
    case "body": {
      const body = BODIES.find((c) => c.id === design.body);
      return {
        title: translateName(body?.name ?? ""),
        help: joinSentences(
          isShort
            ? t("Braço curto, com uns 50 cm.")
            : design.whammy
              ? t("Corpo sólido, com whammy bar.")
              : t("Só o contorno, sem whammy bar."),
          isShort && !hasMiniBody && t("O corpo real é menor que este."),
          !isShort && body?.isApproximate && t("Modelo aproximado."),
        ),
      };
    }
    case "headstock": {
      const headstock = HEADSTOCKS.find((h) => h.id === design.headstock);
      return {
        title: headstock
          ? t("Headstock {name}", { name: getShortName(headstock) })
          : t("Sem headstock"),
        help: headstock
          ? joinSentences(
              prices
                ? t("É só visual e soma {price}.", { price: formatReais(prices.extras.headstock) })
                : t("É só visual."),
              headstock.isApproximate && t("Modelo aproximado."),
            )
          : prices
            ? t("O braço termina reto. Fica menor e mais barata.")
            : t("O braço termina reto. Fica menor."),
      };
    }
    case "colors":
      return {
        title: targetLabel(base),
        color: previewedName ?? getColorName(design[base]),
        help:
          base === "secondary"
            ? t("Contorno, molduras e tarraxas.")
            : t("Frente do corpo, braço, headstock e palheta."),
      };
    case "parts":
      if (!part) return { title: t("Peças"), help: t("Toque em uma peça, aqui ou na guitarra.") };
      return {
        title: targetLabel(part),
        color: previewedName ?? describeColor(design, part),
        help: getPartColorHelp(design, part, prices),
      };
    case "frets": {
      const mode = getFretMode(design);
      return {
        title: t(mode.name),
        color:
          design.frets === "custom" ? (previewedName ?? describeColor(design, "frets")) : undefined,
        help: t(mode.help),
      };
    }
    case "engravedName":
      if (isShort)
        return {
          title: t("Sem nome"),
          help: t("Só o braço da guitarra tem espaço para o nome."),
        };
      return {
        title: "",
        color: hasEngravedName(design)
          ? (previewedName ?? describeColor(design, "engravedName"))
          : undefined,
        help: hasEngravedName(design)
          ? t("{n} de {max} letras.", {
              n: [...design.engravedName].length,
              max: ENGRAVED_NAME_MAX,
            })
          : joinSentences(
              t("Opcional, em relevo no braço."),
              prices && t("Soma {price}.", { price: formatReais(prices.extras.engravedName) }),
            ),
      };
  }
}

function getPartColorHelp(design: Design, part: PartGroup, prices: PriceTable | null): string {
  if (hasThirdColor(design, part))
    return prices
      ? t("Cor própria, preço {price}.", { price: formatColorFee(prices) })
      : t("Uma cor só desta peça.");
  const role = originalColorRole(design, part);
  if (!role) return t("A cor de origem desta peça.");
  return t("Trocada: usa {color}.", {
    color: t(BASE_COLOR_NAMES[role === "primary" ? "secondary" : "primary"]),
  });
}

const getTextSize = (text: string) => {
  const n = [...text].length;
  return n > 12 ? "long" : n > 7 ? "medium" : "short";
};

/** The current choice, in the free area above the guitar's body. */
export function StepTitle(props: Props) {
  const design = useDesign((e) => e.design);
  const { previewedColor } = props;
  const { title, color, help } = getStepText(
    props,
    design,
    useHasMiniBody(design.body),
    useShop((s) => s.prices),
  ) as {
    title: string;
    color?: string;
    help: string;
  };
  return (
    <section className="editor-title" aria-label={t("Escolha atual")}>
      {props.step === "engravedName" && !props.isExamplesOpen && design.size === "guitar" ? (
        <EngravedNameField previewedColor={previewedColor} />
      ) : (
        <h2 key={title} data-size={getTextSize(title)}>
          {title}
        </h2>
      )}
      <p id="editor-help">
        {color && <b>{color}. </b>}
        {help}
      </p>
      {props.step === "body" && !props.isExamplesOpen && (
        <BodyKindOptions onShapeChange={props.onShapeChange} />
      )}
    </section>
  );
}

/**
 * The field is invisible; over it, each typed letter drops in already in the relief color, or in
 * the one under the mouse.
 */
function EngravedNameField({ previewedColor }: { previewedColor: string | null }) {
  const { design, update } = useDesign();
  const letters = [...design.engravedName];
  const hex = toPickerHex(previewedColor ?? targetColor(design, "engravedName"));
  return (
    <div className="editor-name-field" data-size={getTextSize(design.engravedName)}>
      <label className="editor-sr-only" htmlFor="editor-name">
        {t("Nome na guitarra, até {max} letras", { max: ENGRAVED_NAME_MAX })}
      </label>
      <div
        className="editor-letters"
        aria-hidden="true"
        data-dark={hairlineClass(hex) === "editor-hairline-on-dark" || undefined}
        style={{ "--letter-color": hex } as CSSProperties}
      >
        {letters.map((letter, i) => (
          <b key={`${i}${letter}`} style={{ "--i": Math.min(i, 8) } as CSSProperties}>
            {letter}
          </b>
        ))}
      </div>
      <input
        id="editor-name"
        value={design.engravedName}
        maxLength={ENGRAVED_NAME_MAX * 4}
        autoComplete="off"
        autoCapitalize="words"
        enterKeyHint="done"
        spellCheck={false}
        placeholder={t("Seu nome")}
        aria-describedby="editor-help"
        onChange={(e) => update({ engravedName: e.target.value })}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
    </div>
  );
}
