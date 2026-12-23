import type { ComponentType } from "react";
import type { Design, Price } from "../design";
import type { Shop } from "../design/shop";

export interface FinalActionProps {
  design: Design;
  /** `encodeDesign(design)`: the shared link's text, without "#g=". */
  code: string;
  /** null on a site without prices. */
  price: Price | null;
  shop: Shop;
  /** Opens the share sheet, or copies the link. */
  share: () => void;
}

/** What the visitor does with the finished guitar. */
export interface FinalAction {
  /** Button on the top bar. */
  startLabel: string;
  /** Hook. `title` heads the panel; `back` returns to it from the details. */
  useLabels: (code: string) => { title: string; back: string };
  Panel: ComponentType<FinalActionProps>;
}
