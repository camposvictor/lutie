/**
 * The summary in the browser history: the device's Back leaves the summary, not the site.
 *
 * Two entries with the same guitar in the URL: the editor's and, on top of it, the summary's. They
 * carry a mark because pasting another link also fires `popstate`, with an empty state.
 */
type HistoryPlace = "editor" | "summary";
export type HistoryWindow = Pick<Window, "history" | "addEventListener" | "removeEventListener">;

interface HistoryOptions {
  /** URL of the current guitar, with the fragment. */
  link: () => string;
  /** Device Back on the summary. False if the screen could not leave it. */
  onBack: () => boolean;
  /** Device Forward in the editor. False if the screen could not go to the summary. */
  onForward: () => boolean;
}

export function createSummaryHistory(
  { link, onBack, onForward }: HistoryOptions,
  win: HistoryWindow = window,
) {
  const place = () => (win.history.state as { place?: HistoryPlace } | null)?.place ?? null;
  let previous = place();
  let isGoingBack = false;
  /** What the screen shows, or where the animation is heading; null before the first sync. */
  let shownPlace: HistoryPlace | null = null;

  const writeEntry = (method: "pushState" | "replaceState", next: HistoryPlace) => {
    try {
      win.history[method]({ ...win.history.state, place: next }, "", link());
      previous = next;
    } catch {
      // Without history, the on-screen button still works.
    }
  };
  const goBack = () => {
    if (isGoingBack) return;
    isGoingBack = true;
    win.history.back();
  };

  /** The screen reached the summary or left it: the history follows. */
  const sync = (next: HistoryPlace | null) => {
    shownPlace = next;
    if (next === "editor" && place() === "summary") goBack();
    if (next !== "summary" || place() === "summary") return;
    writeEntry("replaceState", "editor");
    writeEntry("pushState", "summary");
  };

  const handlePopState = () => {
    isGoingBack = false;
    const currentPlace = place();
    // Between the two marks, the guitar on screen wins: the other entry may hold an old URL.
    // `hashchange` fires afterwards and already finds the right one.
    if (previous && currentPlace) writeEntry("replaceState", currentPlace);
    previous = currentPlace;
    if (currentPlace === "editor" && shownPlace === "summary" && !onBack())
      writeEntry("pushState", "summary");
    else if (currentPlace === "summary" && shownPlace === "editor" && !onForward()) goBack();
  };

  return {
    sync,
    listen() {
      win.addEventListener("popstate", handlePopState);
      return () => win.removeEventListener("popstate", handlePopState);
    },
  };
}
