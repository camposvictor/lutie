import { describe, expect, it, vi } from "vitest";
import { createSummaryHistory, type HistoryWindow } from "./summaryHistory";

/** One tab's history: `back` and `go` notify immediately, as the browser does shortly after. */
function setupHistory(
  initialEntries: { state: unknown; url: string }[] = [{ state: null, url: "#g=a" }],
) {
  const stack = [...initialEntries];
  let i = stack.length - 1;
  let listener = () => {};
  const screenState = { guitar: "a", backCount: 0, forwardCount: 0, canGoBack: true };
  const go = (step: number) => {
    if (!stack[i + step]) throw new Error("left the site");
    i += step;
    listener();
  };
  const win = {
    history: {
      get state() {
        return stack[i]!.state;
      },
      pushState(state: unknown, _: string, url: string) {
        stack.splice(++i, stack.length, { state, url });
      },
      replaceState(state: unknown, _: string, url: string) {
        stack[i] = { state, url };
      },
      back: vi.fn(() => go(-1)),
    },
    addEventListener: (_: string, f: () => void) => (listener = f),
    removeEventListener: () => {},
  } as unknown as HistoryWindow;
  const summaryHistory = createSummaryHistory(
    {
      link: () => `#g=${screenState.guitar}`,
      onBack: () => {
        if (!screenState.canGoBack) return false;
        screenState.backCount++;
        summaryHistory.sync("editor");
        return true;
      },
      onForward: () => {
        screenState.forwardCount++;
        summaryHistory.sync(null);
        return true;
      },
    },
    win,
  );
  summaryHistory.listen();
  return { summaryHistory, screenState, go, stack, position: () => i, back: win.history.back };
}

describe("createSummaryHistory", () => {
  it("leaves the summary, not the site, on device Back", () => {
    const t = setupHistory();
    t.summaryHistory.sync("editor");
    t.summaryHistory.sync("summary");
    expect(t.stack).toHaveLength(2);
    t.go(-1);
    expect(t.screenState.backCount).toBe(1);
    expect(t.position()).toBe(0);
    expect(t.back).not.toHaveBeenCalled();
  });

  it("leaves no stray entry behind when the on-screen button is used repeatedly", () => {
    const t = setupHistory();
    for (let n = 0; n < 3; n++) {
      t.summaryHistory.sync("summary");
      t.summaryHistory.sync("editor");
      expect(t.position()).toBe(0);
    }
    expect(t.stack).toHaveLength(2);
    expect(t.screenState.backCount).toBe(0);
  });

  it("returns to the summary on Forward with the guitar on screen, not the old one", () => {
    const t = setupHistory();
    t.summaryHistory.sync("summary");
    t.summaryHistory.sync("editor");
    t.screenState.guitar = "b";
    t.go(1);
    expect(t.screenState.forwardCount).toBe(1);
    expect(t.stack[1]!.url).toBe("#g=b");
    t.summaryHistory.sync("summary");
    expect(t.stack).toHaveLength(2);
    t.go(-1);
    expect(t.screenState.backCount).toBe(1);
    expect(t.stack[0]!.url).toBe("#g=b");
  });

  it("opens the editor without a dead Back entry after reloading on the summary", () => {
    const t = setupHistory([
      { state: { place: "editor" }, url: "#g=a" },
      { state: { place: "summary" }, url: "#g=a" },
    ]);
    t.summaryHistory.sync("editor");
    t.summaryHistory.sync("editor");
    expect(t.position()).toBe(0);
    expect(t.screenState.forwardCount).toBe(0);
  });

  it("restores the entry if the screen could not leave the summary", () => {
    const t = setupHistory();
    t.summaryHistory.sync("summary");
    t.screenState.canGoBack = false;
    t.go(-1);
    expect(t.position()).toBe(1);
  });

  it("does not treat a pasted link as Back or lose its URL", () => {
    const t = setupHistory();
    t.summaryHistory.sync("summary");
    t.stack.push({ state: null, url: "#g=c" });
    t.go(1);
    expect(t.screenState.backCount).toBe(0);
    expect(t.stack[2]!.url).toBe("#g=c");
  });
});
