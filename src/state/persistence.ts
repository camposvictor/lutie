import type { StoreApi } from "zustand";
import { encodeDesign, decodeDesign, readFragment, buildShareLink } from "../design/shareLink";
import { INITIAL_DESIGN } from "../design/defaults";
import type { Design, DesignState } from "../design/types";

export const LOCAL_STORAGE_KEY = "polybar:design";
/** Safari refuses many URL changes in a row, as in a color drag. */
const URL_DELAY_MS = 300;

export interface Startup {
  design: Design;
  source: "link" | "local" | "default";
  isLinkInvalid: boolean;
}

export type BrowserWindow = Pick<
  Window,
  "location" | "history" | "localStorage" | "addEventListener"
>;

const getBrowserWindow = (): BrowserWindow | null =>
  typeof window === "undefined" ? null : window;

/** An invalid link opens the default guitar, not the saved one, so the notice makes sense. */
export function readStartup(
  win: BrowserWindow | null = getBrowserWindow(),
  initial: Design = INITIAL_DESIGN,
): Startup {
  const linkText = win ? readFragment(win.location.hash) : null;
  if (linkText !== null) {
    const design = decodeDesign(linkText);
    return design
      ? { design, source: "link", isLinkInvalid: false }
      : { design: initial, source: "default", isLinkInvalid: true };
  }
  const saved = win ? readLocalDesign(win) : null;
  return saved
    ? { design: saved, source: "local", isLinkInvalid: false }
    : { design: initial, source: "default", isLinkInvalid: false };
}

/** Saves the guitar on this device, for people who reopen the URL without the link. */
export function saveDesign(design: Design, win: BrowserWindow | null = getBrowserWindow()): void {
  try {
    win?.localStorage.setItem(LOCAL_STORAGE_KEY, encodeDesign(design));
  } catch {
    // Storage blocked or full: carry on without saving.
  }
}

function readLocalDesign(win: BrowserWindow): Design | null {
  try {
    return decodeDesign(win.localStorage.getItem(LOCAL_STORAGE_KEY) ?? "");
  } catch {
    return null;
  }
}

/**
 * Saves and updates the URL on every change. Otherwise, reloading a page opened from a link would
 * discard the edits. Just opening a link does not overwrite what was saved; finishing its guitar
 * does (`saveDesign`).
 */
export function startPersistence(
  store: Pick<StoreApi<DesignState>, "getState" | "subscribe">,
  win: BrowserWindow | null = getBrowserWindow(),
): void {
  if (!win) return;
  let delayTimer: ReturnType<typeof setTimeout> | undefined;

  const updateUrl = () => {
    clearTimeout(delayTimer);
    delayTimer = undefined;
    try {
      const link = buildShareLink(store.getState().design, win.location.href);
      win.history.replaceState(win.history.state, "", link);
    } catch {
      // The URL is a convenience: the design is still in memory and in the local save.
    }
  };

  store.subscribe((state, previous) => {
    if (state.design === previous.design) return;
    saveDesign(state.design, win);
    clearTimeout(delayTimer);
    delayTimer = setTimeout(updateUrl, URL_DELAY_MS);
  });

  win.addEventListener("pagehide", () => {
    if (delayTimer !== undefined) updateUrl();
  });
  // Pasting another link in the same tab only changes the fragment, without reloading the page.
  win.addEventListener("hashchange", () => {
    const text = readFragment(win.location.hash);
    if (text === null) return;
    const design = decodeDesign(text);
    if (design) return store.getState().replace(design);
    // With the invalid link in the URL, a reload would lose the guitar on screen. Only after this
    // event, though: the editor also reads the URL, to show the notice.
    clearTimeout(delayTimer);
    delayTimer = setTimeout(updateUrl, 0);
  });
}
