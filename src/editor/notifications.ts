import { create } from "zustand";

export interface Notice {
  id: number;
  text: string;
  kind: "ok" | "error";
}

interface NoticesState {
  notice: Notice | null;
  /** Text for screen readers only: chosen color, undo, applied example. */
  announcement: string;
  /** Text that could not be copied; opens the dialog with it ready to select. */
  manualCopy: { title: string; text: string } | null;
}

export const useNotices = create<NoticesState>(() => ({
  notice: null,
  announcement: "",
  manualCopy: null,
}));

let nextId = 1;
let dismissTimer: ReturnType<typeof setTimeout> | undefined;

export function notify(text: string, kind: Notice["kind"] = "ok") {
  clearTimeout(dismissTimer);
  useNotices.setState({ notice: { id: nextId++, text, kind } });
  // Errors stay until dismissed; confirmations go away on their own.
  if (kind === "ok") dismissTimer = setTimeout(dismissNotice, 4000);
}

export function dismissNotice() {
  clearTimeout(dismissTimer);
  useNotices.setState({ notice: null });
}

export function announce(announcement: string) {
  useNotices.setState({ announcement });
}

/** Copies the text; if the browser blocks it, shows it for manual copying. */
export async function copyText(text: string, confirmation: string, manualTitle: string) {
  try {
    await navigator.clipboard.writeText(text);
    notify(confirmation);
  } catch {
    dismissNotice();
    useNotices.setState({ manualCopy: { title: manualTitle, text } });
  }
}
