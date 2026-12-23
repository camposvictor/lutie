import { t, translateName, type Message } from "../design/language";
import { useEffect, useState } from "react";
import { create } from "zustand";
import { PART_GROUP_INFO, formatReais } from "../design/catalog/index";
import {
  calculatePrice,
  getColorRole,
  getGroupColor,
  getPartsWithOwnColor,
  isThirdColor,
  type ColorRole,
  type Design,
  type PartGroup,
  type Price,
} from "../design";
import type { PriceTable } from "../design/shop";
import { isFullCustomization, useDesign, useShop } from "../state/index";
import { withScene } from "./sceneClient";

const ALL_STEPS = [
  { id: "body", name: "Corpo" },
  { id: "headstock", name: "Headstock" },
  { id: "colors", name: "Cores" },
  { id: "parts", name: "Peças" },
  { id: "frets", name: "Botões" },
  { id: "engravedName", name: "Nome" },
] as const;
export type Step = (typeof ALL_STEPS)[number]["id"];
/** Painting part by part is only for the full customization. */
export const getSteps = () => ALL_STEPS.filter((s) => s.id !== "parts" || isFullCustomization());

export type BaseColor = ColorRole;
export type PaintTarget = BaseColor | PartGroup;
export const isBaseColor = (target: PaintTarget): target is BaseColor =>
  target === "primary" || target === "secondary";

/** Shorter names than the catalog's. */
const TARGET_LABELS: Record<BaseColor, Message> & Partial<Record<PartGroup, Message>> = {
  primary: "Cor principal",
  secondary: "Cor dos detalhes",
  bodyOutline: "Contorno do corpo",
  neckBack: "Trás do braço",
  tuners: "Tarraxas",
  frets: "Botões do braço",
  strumBar: "Palheta",
  engravedName: "Letras do nome",
  controls: "Joystick e whammy",
  buttonBezel: "Moldura Start/Select",
  whammyBezel: "Moldura da whammy",
};
export const targetLabel = (target: PaintTarget): string =>
  isBaseColor(target)
    ? t(TARGET_LABELS[target])
    : translateName(TARGET_LABELS[target] ?? PART_GROUP_INFO[target].label);

export const targetColor = (design: Design, target: PaintTarget) =>
  isBaseColor(target) ? design[target] : getGroupColor(design, target);

/** What happened to the parts with their own color, told on the same line that undoes it. */
export const useRecolorNotice = create<{ text: string | null }>(() => ({ text: null }));
let isRecoloring = false;
useDesign.subscribe(({ design }, before) => {
  if (design !== before.design && !isRecoloring) useRecolorNotice.setState({ text: null });
});

function recolorWithNotice(applyChange: () => void, text: string) {
  isRecoloring = true;
  applyChange();
  isRecoloring = false;
  useRecolorNotice.setState({ text });
}

export const BASE_COLOR_NAMES = {
  primary: "a cor principal",
  secondary: "a cor dos detalhes",
} as const;

/** Primary and details paint the whole color role; a part paints only itself. */
export function paintTarget(target: PaintTarget, color: string) {
  const { design, paint, paintRole } = useDesign.getState();
  if (!isBaseColor(target)) return paint(target, color);
  // Outside the full customization, no part loses its color when one of the two changes.
  const n = isFullCustomization() ? getPartsWithOwnColor(design, target).length : 0;
  const applyChange = () => paintRole(target, color);
  if (n > 0)
    recolorWithNotice(
      applyChange,
      n === 1
        ? t("1 peça voltou a seguir {color}.", { color: t(BASE_COLOR_NAMES[target]) })
        : t("{n} peças voltaram a seguir {color}.", { n, color: t(BASE_COLOR_NAMES[target]) }),
    );
  else applyChange();
}

export function resetToTwoColors() {
  recolorWithNotice(
    () => useDesign.getState().resetParts(),
    t("As peças voltaram às cores de origem."),
  );
}

/** Which of the two colors the part departed from; null if it is still in it. */
export const originalColorRole = (design: Design, group: PartGroup): BaseColor | null =>
  getPartsWithOwnColor(design).includes(group) ? getColorRole(group) : null;

/** Which of the guitar's two colors the part is wearing now. */
export function currentColorRole(design: Design, group: PartGroup): BaseColor {
  const role = getColorRole(group);
  const other = role === "primary" ? "secondary" : "primary";
  const color = getGroupColor(design, group);
  return color !== design[role] && color === design[other] ? other : role;
}

export const hasThirdColor = (design: Design, group: PartGroup): boolean =>
  isThirdColor(design, getGroupColor(design, group));

/** Parts painted in another step: the frets and, with LED, the strum bar; the name in its own. */
export function stepForPart(design: Design, group: PartGroup): Step {
  if (group === "engravedName") return "engravedName";
  if (group === "frets" || (group === "strumBar" && design.frets === "led")) return "frets";
  return "parts";
}

/** The fee for straying from the two palette colors, as the options show it. */
export const formatColorFee = ({ colorFee }: PriceTable): string =>
  colorFee === null ? t("a consultar") : `+ ${formatReais(colorFee)}`;

/** The current guitar's price; null on a site without prices. */
export function usePrice(design: Design): Price | null {
  const prices = useShop((s) => s.prices);
  return prices && calculatePrice(design, prices);
}

export function useMedia(query: string) {
  const [matches, setMatches] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const syncMatch = () => setMatches(m.matches);
    syncMatch();
    m.addEventListener("change", syncMatch);
    return () => m.removeEventListener("change", syncMatch);
  }, [query]);
  return matches;
}

export const prefersReducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Phone in portrait: up close, the guitar would pass behind the options. */
const PORTRAIT_QUERY = "(max-width: 899px) and (orientation: portrait)";

/** Where the user left the camera. `isFree` = orbited or zoomed by hand. */
export const useCamera = create(() => ({ isBackView: false, isFree: false }));

/** True while the interface, not a tap in 3D, is changing the focus. */
let isOwnFocusChange = false;
export const isFocusFromInterface = () => isOwnFocusChange;

/**
 * Highlights a part with the whole guitar in view: the outline already tells which one it is. Only
 * the frets need a close-up, and only where it fits. Anyone who tapped in 3D stays on the side they were viewing.
 */
export function showPart(group: PartGroup | null, fromTouch = false) {
  isOwnFocusChange = true;
  useDesign.getState().setFocus(group);
  isOwnFocusChange = false;
  const isBackView = fromTouch ? useCamera.getState().isBackView : group === "neckBack";
  const isClose = !fromTouch && group === "frets" && !matchMedia(PORTRAIT_QUERY).matches;
  useCamera.setState({ isBackView, isFree: false });
  withScene((c) => {
    if (isClose) c.frameGroup(group, 1 / 2.3);
    else if (isBackView) c.viewBack();
    else c.viewFront();
  });
}

export const showWholeGuitar = () => showPart(null);
