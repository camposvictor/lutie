import { t, translateName } from "./language";
import { BODIES, PART_GROUP_INFO, HEADSTOCKS, getColorName } from "./catalog/index";
import {
  calculatePrice,
  getGroupColor,
  isGroupColorVisible,
  getPartsWithOwnColor,
  hasEngravedName,
  type Design,
  type PartGroup,
} from "./index";
import type { PriceTable, Shop } from "./shop";
import { describeColor, getVisibleGroups } from "./visibleParts";

export interface SummaryLine {
  label: string;
  value: string;
}

const FRET_MODE_LABELS = {
  secondary: "Cor dos detalhes",
  notes: "Cinco cores do jogo",
  custom: "Cor própria",
  led: "Translúcidos com LED",
} as const;

function getModelLines(design: Design): SummaryLine[] {
  const isShort = design.size === "cavaquinho";
  return [
    { label: t("Modelo"), value: isShort ? t("Cavaquinho, braço curto") : t("Guitarra") },
    {
      label: t("Corpo"),
      value: translateName(BODIES.find((c) => c.id === design.body)?.name ?? design.body),
    },
    {
      label: t("Tipo de corpo"),
      value: design.fill === "hollow" ? t("Vazado") : t("Sólido"),
    },
    {
      label: t("Headstock"),
      value: translateName(
        HEADSTOCKS.find((h) => h.id === design.headstock)?.name ?? "Sem headstock",
      ),
    },
    { label: t("Botões do braço"), value: t(FRET_MODE_LABELS[design.frets]) },
    {
      label: t("Whammy bar"),
      value: design.whammy ? t("Com whammy bar") : isShort ? t("No joystick") : t("Sem whammy bar"),
    },
    {
      label: t("Nome no braço"),
      value: hasEngravedName(design) ? design.engravedName.trim() : t("Sem nome"),
    },
  ];
}

export function getPartLines(design: Design): (SummaryLine & { group: PartGroup })[] {
  return getVisibleGroups(design).map((group) => ({
    group,
    label: translateName(PART_GROUP_INFO[group].label),
    value: describeColor(design, group),
  }));
}

/**
 * How much of each part is visible from the front, in % of the guitar, measured on screen. The LEDs
 * and the five fret colors are left out: they are not chosen colors.
 */
const VISIBLE_AREA: Record<PartGroup, number> = {
  bodyFront: 48,
  neckFront: 18,
  headstockFront: 8.5,
  bodyOutline: 4,
  frets: 3.7,
  controlPlate: 3.5,
  controls: 3,
  strumBarBezel: 2.7,
  tuners: 2.2,
  engravedName: 2,
  strumBar: 1.9,
  whammyBezel: 1.6,
  buttonBezel: 1.3,
  joystickBezel: 0.7,
  bottomCap: 0.6,
  neckBack: 0.5,
};
/** On a hollow body, the outline is the whole body and weighs as much as the neck. */
const HOLLOW_OUTLINE_AREA = 19;

/** Colors visible on the guitar, without repeats, from most to least present. */
export function getColorsByVisibleArea(design: Design): string[] {
  const area = new Map<string, number>();
  for (const group of getVisibleGroups(design)) {
    if (!isGroupColorVisible(design, group)) continue;
    const color = getGroupColor(design, group);
    const isHollow = group === "bodyOutline" && design.fill === "hollow";
    const weight = isHollow ? HOLLOW_OUTLINE_AREA : VISIBLE_AREA[group];
    area.set(color, (area.get(color) ?? 0) + weight);
  }
  return [...area].sort((a, b) => b[1] - a[1]).map(([color]) => color);
}

/** Which parts have a color other than their default: the name if just one, otherwise how many. */
export function summarizeOwnColors(
  design: Design,
  getPartName: (group: PartGroup) => string,
): string | null {
  const parts = getPartsWithOwnColor(design);
  const [onlyPart] = parts;
  if (!onlyPart) return null;
  return parts.length === 1 ? getPartName(onlyPart) : t("{n} peças", { n: parts.length });
}

/** Plain spaces: this text is pasted elsewhere. */
const formatReais = (value: number) => `R$ ${value}`;

function getPriceLines(design: Design, prices: PriceTable): string[] {
  const price = calculatePrice(design, prices);
  return [
    "",
    t("Preço estimado"),
    `${design.size === "cavaquinho" ? t("Cavaquinho") : t("Guitarra")}: ${formatReais(price.base)}`,
    ...price.extras.map((extra) => `${translateName(extra.label)}: + ${formatReais(extra.value)}`),
    ...price.onRequest.map((item) => `${translateName(item)}: ${t("a consultar")}`),
    price.onRequest.length > 0
      ? t("Total a partir de: {price}, sem frete", { price: formatReais(price.total) })
      : t("Total: {price}, sem frete", { price: formatReais(price.total) }),
  ];
}

/** Omit `link` when it is sent separately. */
export function buildSummaryText(
  design: Design,
  { shop, link }: { shop: Pick<Shop, "name" | "prices">; link?: string },
): string {
  const formatLine = ({ label, value }: SummaryLine) => `${label}: ${value}`;
  return [
    t("Guitarra {shop}", { shop: shop.name }),
    ...getModelLines(design).map(formatLine),
    "",
    t("Cores por peça"),
    ...getPartLines(design).map(formatLine),
    ...(shop.prices ? getPriceLines(design, shop.prices) : []),
    ...(link ? ["", link] : []),
  ].join("\n");
}

/** Text alternative to the 3D view. */
export function describeGuitar(design: Design): string {
  const [, body, kind, headstock] = getModelLines(design);
  return [
    t("{size} {body}, primária {primary} e secundária {secondary}", {
      size: design.size === "cavaquinho" ? t("Cavaquinho") : t("Guitarra"),
      body: body?.value ?? "",
      primary: getColorName(design.primary),
      secondary: getColorName(design.secondary),
    }),
    t("corpo {kind}", { kind: kind?.value.toLowerCase() ?? "" }),
    design.headstock ? t("headstock {name}", { name: headstock?.value ?? "" }) : t("sem headstock"),
    t("botões: {mode}", { mode: t(FRET_MODE_LABELS[design.frets]).toLowerCase() }),
    design.whammy ? t("com whammy bar") : t("sem whammy bar"),
    hasEngravedName(design)
      ? t("nome {name}", { name: design.engravedName.trim() })
      : t("sem nome"),
  ].join(", ");
}
