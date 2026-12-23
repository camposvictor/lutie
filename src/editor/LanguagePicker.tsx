import { useId, useRef, type ToggleEvent } from "react";
import { LANGUAGES, t, type LanguageId } from "../design/language";
import { chooseLanguage, useLanguage, useShop } from "../state/index";
import { useRecolorNotice } from "./editorLogic";
import { Flag } from "./Flag";
import "./language.css";

const SCREEN_MARGIN = 8;

/**
 * Only on a site that leaves the language to the visitor. A native list cannot show flags; the
 * popover closes by itself with Escape, a tap outside or the choice.
 */
export function LanguagePicker() {
  const { language } = useLanguage();
  const isOffered = useShop((shop) => shop.language === "visitor");
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuId = useId();
  if (!isOffered) return null;

  /** A popover is placed against the screen, not against its button. */
  function place(e: ToggleEvent<HTMLDivElement>) {
    if (e.newState !== "open" || !button.current) return;
    const anchor = button.current.getBoundingClientRect();
    const { offsetWidth, offsetHeight, style } = e.currentTarget;
    const isInLowerHalf = anchor.top > innerHeight / 2;
    const left = Math.min(anchor.left, innerWidth - offsetWidth - SCREEN_MARGIN);
    const top = isInLowerHalf ? anchor.top - offsetHeight - 6 : anchor.bottom + 6;
    style.left = `${Math.max(SCREEN_MARGIN, left)}px`;
    style.top = `${Math.max(SCREEN_MARGIN, top)}px`;
    addEventListener("resize", () => menu.current?.hidePopover(), { once: true });
  }

  function choose(next: LanguageId) {
    // Already written, in the previous language.
    useRecolorNotice.setState({ text: null });
    chooseLanguage(next);
    menu.current?.hidePopover();
  }

  const current = LANGUAGES.find(({ id }) => id === language)?.name ?? "";
  return (
    <>
      <button
        ref={button}
        type="button"
        className="editor-button editor-language-picker"
        aria-label={`${t("Idioma")}: ${current}`}
        title={t("Idioma")}
        popoverTarget={menuId}
      >
        <Flag language={language} />
        <span className="editor-label">{current}</span>
      </button>
      <div
        ref={menu}
        id={menuId}
        popover="auto"
        className="editor-language-menu"
        role="group"
        aria-label={t("Idioma")}
        onToggle={place}
      >
        {LANGUAGES.map(({ id, name }) => (
          <button
            key={id}
            type="button"
            lang={id}
            aria-current={id === language || undefined}
            onClick={() => choose(id)}
          >
            <Flag language={id} />
            {name}
          </button>
        ))}
      </div>
    </>
  );
}
