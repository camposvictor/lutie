import { t } from "../design/language";
import type { Design } from "../design";
import type { Shop } from "../design/shop";
import { buildShareLink } from "../design/shareLink";
import { notify, copyText } from "./notifications";
import { buildSummaryText } from "../design/summary";

export const shareLinkFor = (design: Design) => buildShareLink(design, window.location.href);

/** Share sheet on touch screens only; on desktop, copying is more direct. */
export async function shareDesign(design: Design, shop: Shop) {
  const url = shareLinkFor(design);
  if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
    try {
      await navigator.share({
        title: t("Minha guitarra {shop}", { shop: shop.name }),
        text: buildSummaryText(design, { shop }),
        url,
      });
      return;
    } catch (error) {
      // Closing the sheet means giving up; any other error falls back to copying.
      if (error instanceof DOMException && error.name === "AbortError") return;
    }
  }
  await copyText(url, t("Link copiado"), t("Link da guitarra"));
}

export const copySummary = (design: Design, shop: Shop) =>
  copyText(
    buildSummaryText(design, { shop, link: shareLinkFor(design) }),
    shop.prices ? t("Resumo copiado, com preço e link") : t("Resumo copiado, com o link"),
    t("Resumo da guitarra"),
  );

export async function downloadImage(captureImage: () => Promise<Blob>, fileName: string) {
  try {
    const objectUrl = URL.createObjectURL(await captureImage());
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = fileName;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
    notify(t("Imagem baixada"));
  } catch {
    notify(t("Não foi possível gerar a imagem. O 3D precisa estar na tela."), "error");
  }
}
