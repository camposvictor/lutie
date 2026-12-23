import { t } from "../design/language";
import { useEffect, useRef } from "react";
import { dismissNotice, useNotices } from "./notifications";
import { Icon } from "./drawings";

export function Notices() {
  const { notice, announcement, manualCopy } = useNotices();
  const dialog = useRef<HTMLDialogElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!manualCopy) return;
    dialog.current?.showModal();
    textarea.current?.select();
  }, [manualCopy]);

  return (
    <>
      <p className="editor-sr-only" aria-live="polite">
        {announcement}
      </p>
      <div className="editor-notices" role="status">
        {notice && (
          <div className="editor-notice" data-type={notice.kind} key={notice.id}>
            <span>{notice.text}</span>
            <button
              type="button"
              className="editor-close"
              onClick={dismissNotice}
              aria-label={t("Fechar aviso")}
            >
              <Icon name="close" />
            </button>
          </div>
        )}
      </div>
      <dialog
        ref={dialog}
        className="editor-dialog"
        aria-labelledby="editor-dialog-title"
        onClose={() => useNotices.setState({ manualCopy: null })}
      >
        <h2 id="editor-dialog-title">{manualCopy?.title}</h2>
        <p>{t("O navegador bloqueou a cópia. Selecione o texto e copie.")}</p>
        <textarea
          ref={textarea}
          readOnly
          rows={3}
          aria-labelledby="editor-dialog-title"
          value={manualCopy?.text ?? ""}
          onFocus={(e) => e.currentTarget.select()}
        />
        <button
          type="button"
          className="editor-text-button"
          onClick={() => dialog.current?.close()}
        >
          {t("Fechar")}
        </button>
      </dialog>
    </>
  );
}
