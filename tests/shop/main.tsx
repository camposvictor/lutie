/**
 * A made-up shop with everything a real one can change: what the end-to-end tests drive, and an
 * example to copy from.
 */
import type { CatalogExtension } from "../../src/design/catalog/index";
import { DEFAULT_DESIGN } from "../../src/design/index";
import type { Shop } from "../../src/design/shop";
import { TEST_SHOP } from "../../src/design/testShop";
import type { FinalAction } from "../../src/editor/finalAction";
import { mountEditor } from "../../src/editor/mountEditor";
import { getBodyDrawing } from "../../src/editor/silhouettes";
import { updatePrices } from "../../src/state/index";

const shop: Shop = {
  ...TEST_SHOP,
  logo: { src: "./logo.svg", width: 120, height: 36 },
  homeUrl: "./",
  imageFileName: "guitarra-de-teste.png",
};

/** Its GLB comes from the layer in public/. */
const catalog: CatalogExtension = {
  bodies: [
    {
      id: "lua",
      name: "Corpo Lua",
      shortName: "Lua",
      linkCode: "9",
      officialModel: null,
      isApproximate: false,
    },
  ],
  presets: [
    {
      id: "night",
      name: "Noite",
      design: { ...DEFAULT_DESIGN, body: "lua", primary: "dark-blue" },
    },
  ],
};

const order: FinalAction = {
  startLabel: "Encomendar",
  useLabels: () => ({ title: "Faça o seu pedido", back: "Voltar ao pedido" }),
  Panel: ({ code, price, share }) => (
    <div>
      <p>
        Pedido {code}, total {price?.total}
      </p>
      <button type="button" className="key primary" onClick={share}>
        <span className="face">Compartilhar a guitarra</span>
      </button>
    </div>
  ),
};

mountEditor(document.getElementById("root")!, {
  shop,
  finalAction: order,
  catalog,
  drawings: { bodies: { lua: getBodyDrawing("warlock") } },
});

// As a shop does when its prices arrive after the page.
window.addEventListener("test:prices", (event) =>
  updatePrices((event as CustomEvent<Parameters<typeof updatePrices>[0]>).detail),
);
