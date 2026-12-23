import { t } from "../design/language";
import { useEffect } from "react";
import { getColorName } from "../design/catalog/index";
import { useDesign } from "../state/index";
import { announce } from "./notifications";

function announceColors(actionLabel: string) {
  const { primary, secondary } = useDesign.getState().design;
  announce(
    t("{action}: {primary} e {secondary}", {
      action: actionLabel,
      primary: getColorName(primary),
      secondary: getColorName(secondary),
    }),
  );
}

/** Fields where Ctrl+Z already undoes typing; radio, checkbox and color inputs do not count. */
const TEXT_FIELD_SELECTOR =
  'textarea, select, [contenteditable="true"], input:not([type="radio"], [type="checkbox"], [type="color"])';

export function useShortcuts(isActive = true) {
  useEffect(() => {
    if (!isActive) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== "z") return;
      if (e.target instanceof Element && e.target.closest(TEXT_FIELD_SELECTOR)) return;
      e.preventDefault();
      const { undo, redo, canUndo, canRedo } = useDesign.getState();
      if (e.shiftKey ? !canRedo : !canUndo) return;
      if (e.shiftKey) redo();
      else undo();
      announceColors(e.shiftKey ? t("Refeito") : t("Desfeito"));
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isActive]);
}
