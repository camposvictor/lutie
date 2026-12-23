import { getLanguage, t, translateName } from "../design/language";
import { useEffect, useRef, useState } from "react";
import {
  BODIES,
  HEADSTOCKS,
  getColorName,
  PRICE_LABELS,
  formatReais,
} from "../design/catalog/index";
import { getPartsWithOwnColor, hasEngravedName, type Design, type Price } from "../design";
import { encodeDesign } from "../design/shareLink";
import { getColorsByVisibleArea, getPartLines, summarizeOwnColors } from "../design/summary";
import { useDesign, useShop } from "../state/index";
import type { FinalAction } from "./finalAction";
import { copySummary, downloadImage, shareDesign } from "./share";
import { capturePoster } from "./poster";
import { Credits } from "./Credits";
import { Icon, Thumbnail } from "./drawings";
import { hasThirdColor, targetLabel, usePrice } from "./editorLogic";
import type { FinaleState } from "./useFinale";

const FRET_MODE_LABELS = {
  secondary: "Como os detalhes",
  led: "Com LED",
  notes: "Cinco cores",
  custom: "Cor própria",
} as const;

/**
 * "A", "A e B", "A, B e C"; long lists show four names and count the rest. The copied text goes
 * part by part.
 */
function formatList(names: string[]): string {
  const parts =
    names.length > 5 ? [...names.slice(0, 4), t("mais\u00a0{n}", { n: names.length - 4 })] : names;
  return new Intl.ListFormat(getLanguage()).format(parts);
}

function getSummaryRows(d: Design): [string, string][] {
  const body = translateName(BODIES.find((c) => c.id === d.body)?.name ?? "");
  const isShort = d.size === "cavaquinho";
  const kind =
    d.fill === "hollow" ? t("vazado") : d.whammy ? t("sólido com whammy bar") : t("sólido");
  const ownColors = summarizeOwnColors(d, targetLabel);
  const ownColorsLabel = getPartsWithOwnColor(d).some((g) => hasThirdColor(d, g))
    ? t("Cor própria")
    : t("Cor trocada");
  return [
    ...(isShort ? [[t("Modelo"), t("Cavaquinho, braço curto")] as [string, string]] : []),
    [t("Corpo"), `${body}, ${kind}`],
    [
      t("Headstock"),
      translateName(HEADSTOCKS.find((h) => h.id === d.headstock)?.name ?? "Sem headstock"),
    ],
    [t("Cores"), formatList(getColorsByVisibleArea(d).map(getColorName))],
    ...(ownColors ? [[ownColorsLabel, ownColors] as [string, string]] : []),
    [t("Botões"), t(FRET_MODE_LABELS[d.frets])],
    ...(hasEngravedName(d) ? [[t("Nome"), d.engravedName.trim()] as [string, string]] : []),
  ];
}

const EXTRA_LABELS: Record<string, string> = {
  [PRICE_LABELS.led]: "LED nos botões",
  [PRICE_LABELS.fretsNotes]: "Botões em cinco cores",
};

function getPriceRows(design: Design, price: Price): [string, string][] {
  return [
    [design.size === "cavaquinho" ? t("Cavaquinho") : t("Guitarra"), formatReais(price.base)],
    ...price.extras.map((x): [string, string] => [
      translateName(EXTRA_LABELS[x.label] ?? x.label),
      `+ ${formatReais(x.value)}`,
    ]),
    ...price.onRequest.map((x): [string, string] => [
      translateName(EXTRA_LABELS[x] ?? x),
      t("a consultar"),
    ]),
  ];
}

/** Everything shown over the stage outside editing. */
export function Finale({ finale, action }: { finale: FinaleState; action: FinalAction }) {
  const { act, moment } = finale;
  return (
    <>
      {(act === "fadingOut" || moment === "show") && (
        <>
          {/* For touch and mouse only; the keyboard has the button and Esc. */}
          <div
            className="editor-curtain"
            onMouseDown={(e) => e.preventDefault()}
            onClick={finale.skipOnTap}
          />
          <button
            type="button"
            className="editor-button editor-skip"
            autoFocus
            // An Enter still held down from Finalizar is not a request to skip.
            onKeyDown={(e) => e.repeat && e.key === "Enter" && e.preventDefault()}
            onClick={finale.skipOnTap}
          >
            {t("Pular")}
          </button>
        </>
      )}
      {/* Mounted while still dark, off-screen and unfocusable: ready when it has to rise. */}
      {moment !== "building" && (
        <>
          <button
            type="button"
            className="key small editor-back-to-editing"
            inert={moment === "show"}
            disabled={act === "returning"}
            onClick={finale.backToEditing}
          >
            <span className="face">
              <Icon name="back" />
              {t("Voltar e mudar")}
            </span>
          </button>
          <Summary isReady={moment === "final"} action={action} />
        </>
      )}
      <div className="editor-veil" />
    </>
  );
}

const Rows = ({ rows }: { rows: readonly [string, string][] }) => (
  <dl>
    {rows.map(([label, value]) => (
      <div key={label}>
        <dt>{label}</dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>
);

/**
 * The sheet the user is left with after the show. It opens on the shop's final action, next to the
 * guitar's ticket; the details take the same space.
 */
function Summary({ isReady, action }: { isReady: boolean; action: FinalAction }) {
  const design = useDesign((e) => e.design);
  const shop = useShop();
  const price = usePrice(design);
  const code = encodeDesign(design);
  const labels = action.useLabels(code);
  const [showsDetails, setShowsDetails] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (isReady) titleRef.current?.focus({ preventScroll: true });
  }, [isReady]);
  const switchView = () => {
    setShowsDetails(!showsDetails);
    // The clicked button leaves the screen, and the keyboard would lose its place.
    titleRef.current?.focus({ preventScroll: true });
  };
  const share = () => void shareDesign(design, shop);
  const total = price && (
    <p className="editor-summary-total">
      <span>
        {price.onRequest.length > 0 ? t("Sem frete, a partir de") : t("Total estimado, sem frete")}
      </span>
      <strong data-turn={5}>{formatReais(price.total)}</strong>
    </p>
  );
  return (
    <aside
      className="editor-summary"
      aria-label={t("Resumo da guitarra")}
      inert={!isReady}
      data-view={showsDetails ? "details" : "action"}
      data-has-prices={price ? "" : undefined}
    >
      <div className="editor-summary-specs">
        <h2 ref={titleRef} tabIndex={-1}>
          {showsDetails ? t("A sua guitarra") : labels.title}
        </h2>
        {showsDetails ? (
          <Rows rows={getSummaryRows(design)} />
        ) : (
          <>
            <Thumbnail design={design} />
            {total}
            <button type="button" className="key small editor-summary-switch" onClick={switchView}>
              <span className="face">{t("Ver detalhes")}</span>
            </button>
          </>
        )}
      </div>
      {showsDetails ? (
        <>
          <div className="editor-summary-prices">
            {price ? (
              <Rows rows={getPriceRows(design, price)} />
            ) : (
              <Rows rows={getPartLines(design).map(({ label, value }) => [label, value])} />
            )}
            <div className="editor-minor">
              {shop.prices && (
                <p className="editor-summary-note">
                  {t("Preços de {date}, sem frete.", {
                    date: shop.prices.checkedOn.split("-").reverse().join("/"),
                  })}
                </p>
              )}
              <Credits />
            </div>
          </div>
          <div className="editor-summary-footer">
            {total}
            <div className="editor-summary-actions">
              <button
                type="button"
                className="link underlined"
                onClick={() => void copySummary(design, shop)}
              >
                {t("Copiar resumo")}
              </button>
              <button type="button" className="link underlined" onClick={share}>
                {t("Compartilhar")}
              </button>
              <button
                type="button"
                className="link underlined"
                aria-label={t("Baixar imagem")}
                onClick={() => void downloadImage(capturePoster, shop.imageFileName)}
              >
                {t("Imagem")}
              </button>
            </div>
            <button type="button" className="key primary" onClick={switchView}>
              <span className="face">{labels.back}</span>
            </button>
          </div>
        </>
      ) : (
        <action.Panel design={design} code={code} price={price} shop={shop} share={share} />
      )}
    </aside>
  );
}
