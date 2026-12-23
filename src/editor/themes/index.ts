/**
 * Visuals of the editor. The Original is just the usual CSS; Silk hangs on `[data-visual="silk"]`.
 */
import { create } from "zustand";
import { useShop } from "../../state/index";
import { parseTheme, readInitialTheme, saveTheme, type ThemeId } from "../../state/themeChoice";
import "./picker.css";
import "./silk/variables.css";
import "./silk/editing.css";
import "./silk/finale.css";

export const useTheme = create<{ theme: ThemeId }>(() => ({ theme: "original" }));

/** Only after the shop is known: the default and the storage key are its own. */
export const startTheme = () =>
  useTheme.setState({ theme: readInitialTheme(location.search, useShop.getState()) });

export function chooseTheme(text: string) {
  const theme = parseTheme(text);
  if (!theme) return;
  useTheme.setState({ theme });
  saveTheme(useShop.getState().themeStorageKey, theme);
}

/** With the LED lit, the room gets darker at the end. In Silk the background is paper, not light. */
export const dimsRoom = ({ dataset }: HTMLElement) =>
  dataset.led !== undefined && dataset.visual !== "silk";
