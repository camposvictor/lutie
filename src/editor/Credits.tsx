import { t } from "../design/language";
import { useShop } from "../state/index";

export function Credits() {
  const aboutUrl = useShop((shop) => shop.aboutUrl);
  return (
    <p className="editor-credits">
      {t("Modelos de")}{" "}
      <a
        href="https://www.printables.com/model/277183-polybar-system-3d-printed-guitar-controllers"
        target="_blank"
        rel="noreferrer"
      >
        Three Pieces Controllers
      </a>
      {t(", modificados,")}{" "}
      <a
        href="https://creativecommons.org/licenses/by-nc-sa/4.0/deed.pt-br"
        target="_blank"
        rel="license noreferrer"
      >
        CC BY-NC-SA 4.0
      </a>
      .{" "}
      <a href={`${import.meta.env.BASE_URL}third-party-licenses.txt`} target="_blank">
        {t("Licenças")}
      </a>
      {aboutUrl && (
        <>
          {" · "}
          <a href={aboutUrl} target="_blank" rel="noreferrer">
            {t("Sobre o projeto")}
          </a>
        </>
      )}
    </p>
  );
}
