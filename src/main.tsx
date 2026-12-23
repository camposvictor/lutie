import { t } from "./design/language";
import { DEFAULT_SHOP } from "./design/shop";
import { mountEditor } from "./editor/mountEditor";
import { useLanguage } from "./state/index";

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element in index.html");

const nameTab = () => {
  document.title = t("Lutiê | Monte sua guitarra em 3D");
};
useLanguage.subscribe(nameTab);

mountEditor(root, { shop: DEFAULT_SHOP });
