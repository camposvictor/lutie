import { LANGUAGES, parseLanguage, t } from "../design/language";
import { chooseLanguage, useLanguage, useShop } from "../state/index";
import { useRecolorNotice } from "./editorLogic";

/** Only on a site that leaves the language to the visitor. A native list, like the theme's. */
export function LanguagePicker() {
  const { language } = useLanguage();
  const isOffered = useShop((shop) => shop.language === "visitor");
  if (!isOffered) return null;
  return (
    <label className="editor-theme-picker editor-language-picker" title={t("Idioma")}>
      <svg className="editor-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <circle cx="12" cy="12" r="8" />
        <path d="M4 12h16M12 4c-5 5-5 11 0 16M12 4c5 5 5 11 0 16" />
      </svg>
      <select
        aria-label={t("Idioma")}
        value={language}
        onChange={(e) => {
          const next = parseLanguage(e.target.value);
          if (!next) return;
          // Already written, in the previous language.
          useRecolorNotice.setState({ text: null });
          chooseLanguage(next);
        }}
      >
        {LANGUAGES.map(({ id, name }) => (
          <option key={id} value={id} lang={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
