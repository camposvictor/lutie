import { t } from "../design/language";
import type { CSSProperties } from "react";
import { useShop } from "../state/index";
import "./brand.css";

/** The shop's logo or written name, linked to its home page when there is one. */
export function Brand() {
  const { name, logo, homeUrl } = useShop();
  const mark = (
    <span
      className={logo ? "editor-logo" : undefined}
      style={
        logo
          ? ({
              // Absolute: the browser would look for a relative one next to the stylesheet.
              "--logo": `url("${new URL(logo.src, document.baseURI).href}")`,
              "--logo-height": `${logo.height}px`,
              aspectRatio: `${logo.width} / ${logo.height}`,
            } as CSSProperties)
          : undefined
      }
    >
      {name}
    </span>
  );
  return (
    <h1 className="editor-brand">
      {homeUrl ? (
        <a href={homeUrl} title={t("Voltar para o início")}>
          {mark}
        </a>
      ) : (
        mark
      )}
    </h1>
  );
}
