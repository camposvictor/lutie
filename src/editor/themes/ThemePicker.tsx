import { t } from "../../design/language";
import { useShop } from "../../state/index";
import { THEMES } from "../../state/themeChoice";
import { chooseTheme, useTheme } from ".";

/** Native list: tells both names and the current one to keyboard, touch and screen readers. */
export function ThemePicker() {
  const theme = useTheme((e) => e.theme);
  const isLocked = useShop((shop) => shop.lockTheme);
  if (isLocked) return null;
  return (
    <label className="editor-theme-picker" title={t("Tema da tela")}>
      <svg className="editor-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <circle cx="12" cy="12" r="8" />
        <path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" />
      </svg>
      <span className="editor-theme-label" aria-hidden="true">
        {t("Tema")}
      </span>
      <select
        aria-label={t("Tema da tela")}
        value={theme}
        onChange={(e) => chooseTheme(e.target.value)}
      >
        {THEMES.map(({ id, name }) => (
          <option key={id} value={id}>
            {t(name)}
          </option>
        ))}
      </select>
    </label>
  );
}
