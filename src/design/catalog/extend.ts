import { BODIES, HEADSTOCKS, type BodyInfo, type HeadstockInfo } from "./parts";
import { PRESETS, type Preset } from "./presets";

export interface CatalogExtension {
  /** An entry with a known id replaces it; a new one goes to the end. */
  bodies?: readonly BodyInfo[];
  headstocks?: readonly HeadstockInfo[];
  /** Replaces the whole list. */
  presets?: readonly Preset[];
}

/**
 * Adds a shop's own models to the catalog. Once, before anything reads a link or draws: in the
 * browser `mountEditor` does it, and a server that decodes links calls it by itself.
 */
export function extendCatalog({ bodies = [], headstocks = [], presets }: CatalogExtension): void {
  merge(BODIES as BodyInfo[], bodies);
  merge(HEADSTOCKS as HeadstockInfo[], headstocks);
  if (presets) (PRESETS as Preset[]).splice(0, PRESETS.length, ...presets);
}

function merge<T extends { id: string; linkCode: string }>(list: T[], extras: readonly T[]) {
  for (const extra of extras) {
    if (!/^[0-9a-wyz]$/.test(extra.linkCode))
      throw new Error(`"${extra.id}" needs one letter or digit as linkCode, other than x`);
    const taken = list.find((item) => item.linkCode === extra.linkCode && item.id !== extra.id);
    if (taken) throw new Error(`"${extra.id}" and "${taken.id}" share linkCode ${extra.linkCode}`);
    const index = list.findIndex((item) => item.id === extra.id);
    if (index < 0) list.push(extra);
    else list[index] = extra;
  }
}
