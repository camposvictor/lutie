import { t } from "../design/language";
import { hasEngravedName } from "../design";
import { decodeDesign } from "../design/shareLink";
import type { FinalAction, FinalActionProps } from "./finalAction";
import { capturePoster } from "./poster";
import { copySummary, downloadImage } from "./share";

/** The default action: the visitor takes the guitar along, as text, link or picture. */
function CopySummary({ design, shop, share }: FinalActionProps) {
  return (
    <div className="editor-copy-summary">
      <p className="editor-summary-hint">
        {shop.contacts.length > 0 ? (
          <>
            {t("Envie o resumo para encomendar:")}{" "}
            {shop.contacts.map(({ label, href }, i) => (
              <span key={href}>
                {i > 0 && ", "}
                <a href={href}>{label}</a>
              </span>
            ))}
            .
          </>
        ) : (
          t("O resumo leva as peças, as cores e o link que abre esta guitarra.")
        )}
      </p>
      <button type="button" className="key primary" onClick={() => void copySummary(design, shop)}>
        <span className="face">{t("Copiar resumo")}</span>
      </button>
      <div className="editor-summary-actions">
        <button type="button" className="link underlined" onClick={share}>
          {t("Compartilhar")}
        </button>
        <button
          type="button"
          className="link underlined"
          onClick={() => void downloadImage(capturePoster, shop.imageFileName)}
        >
          {t("Baixar imagem")}
        </button>
      </div>
    </div>
  );
}

export const copySummaryAction: FinalAction = {
  startLabel: "Finalizar",
  useLabels: (code) => {
    const design = decodeDesign(code);
    const isNamed = design !== null && hasEngravedName(design);
    return {
      title: isNamed ? t("Pronta, e com o seu nome.") : t("Esta é a sua."),
      back: t("Voltar"),
    };
  },
  Panel: CopySummary,
};
