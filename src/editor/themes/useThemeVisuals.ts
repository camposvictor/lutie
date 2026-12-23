import type { RefObject } from "react";
import type { Design } from "../../design";
import { useTheme } from "./index";
import { inksFor } from "./silk/inks";
import { editingPlates, finalePlates } from "./silk/plates";
import { useCoverage } from "./silk/useCoverage";

/**
 * Everything the theme adds to the `.editor` element. `covers`: the guitar is behind the editing
 * interface. `inks` is null in the Original, which has no poster.
 */
export function useThemeVisuals(
  root: RefObject<HTMLElement | null>,
  design: Pick<Design, "primary" | "secondary">,
  covers: boolean,
  isNarrow: boolean,
) {
  const theme = useTheme((e) => e.theme);
  const isSilk = theme === "silk";
  useCoverage(root, (isSilk || isNarrow) && covers);
  const inks = isSilk ? inksFor(design) : null;
  const variables: Record<`--${string}`, string> = inks
    ? { "--poster-field": inks.field, ...editingPlates(), ...finalePlates(inks.field) }
    : {};
  return { theme, inks, variables };
}
