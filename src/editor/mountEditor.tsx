import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BODIES, HEADSTOCKS, extendCatalog, type CatalogExtension } from "../design/catalog/index";
import type { Shop } from "../design/shop";
import { preloadModels } from "../models/availability";
import { startDesign, startLanguage, useDesign, useShop } from "../state/index";
import { copySummaryAction } from "./CopySummaryAction";
import Editor from "./Editor";
import type { FinalAction } from "./finalAction";
import {
  extendDrawings,
  getBodyDrawing,
  getHeadstockDrawing,
  type ModelDrawings,
} from "./silhouettes";
import { startTheme } from "./themes/index";
import "./root.css";

export interface EditorOptions {
  shop: Shop;
  /** What the final screen offers. By default, copying the summary and sharing. */
  finalAction?: FinalAction;
  /** Bodies, headstocks, names and examples of the shop's own. */
  catalog?: CatalogExtension;
  /** Drawings of the models in `catalog`, and of the cavaquinho bodies ("<body>-mini"). */
  drawings?: ModelDrawings;
}

/** Once per page. The models of a shop's own catalog go in a layer: see vite.shared.ts. */
export function mountEditor(root: HTMLElement, options: EditorOptions): void {
  const { shop, finalAction = copySummaryAction, catalog = {}, drawings = {} } = options;
  useShop.setState(shop);
  startLanguage(shop);
  extendCatalog(catalog);
  extendDrawings(drawings);
  // Throws now, and not when the visitor picks the model.
  for (const { id } of BODIES) getBodyDrawing(id);
  for (const { id } of HEADSTOCKS) getHeadstockDrawing(id);
  startDesign();
  startTheme();

  // The scene is what reports the failure.
  preloadModels(useDesign.getState().design).catch(() => {});

  createRoot(root).render(
    <StrictMode>
      <div className="app-frame">
        <Editor finalAction={finalAction} />
      </div>
    </StrictMode>,
  );
}
