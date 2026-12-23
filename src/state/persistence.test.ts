import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encodeDesign } from "../design/shareLink";
import { INITIAL_DESIGN, DEFAULT_DESIGN } from "../design/defaults";
import {
  LOCAL_STORAGE_KEY,
  saveDesign,
  startPersistence,
  readStartup,
  type BrowserWindow,
} from "./persistence";
import { createUseDesign } from "./store";

const linkedDesign = { ...DEFAULT_DESIGN, engravedName: "Link" };
const saved = { ...DEFAULT_DESIGN, engravedName: "Local" };

function createFakeWindow(hash = "", local: Record<string, string> = {}) {
  const listeners: Record<string, () => void> = {};
  const location = { hash, href: `https://exemplo.test/${hash}` };
  const win = {
    location,
    history: {
      state: null,
      replaceState: vi.fn((_state: unknown, _title: string, url: string) => {
        location.href = url;
      }),
    },
    localStorage: {
      getItem: (key: string) => local[key] ?? null,
      setItem: (key: string, value: string) => {
        local[key] = value;
      },
    },
    addEventListener: (type: string, listener: () => void) => {
      listeners[type] = listener;
    },
  };
  return { win: win as unknown as BrowserWindow, location, local, listeners };
}

function blockLocalStorage(win: BrowserWindow) {
  Object.defineProperty(win, "localStorage", {
    get() {
      throw new Error("blocked");
    },
  });
}

describe("readStartup", () => {
  const local = { [LOCAL_STORAGE_KEY]: encodeDesign(saved) };

  it("follows the order link, local save, default", () => {
    const { win } = createFakeWindow(`#g=${encodeDesign(linkedDesign)}`, local);
    expect(readStartup(win)).toMatchObject({ design: linkedDesign, source: "link" });
    expect(readStartup(createFakeWindow("", local).win)).toMatchObject({
      design: saved,
      source: "local",
    });
    expect(readStartup(createFakeWindow().win)).toMatchObject({ source: "default" });
    expect(readStartup(null).design).toEqual(INITIAL_DESIGN);
    expect(readStartup(null, DEFAULT_DESIGN).design).toEqual(DEFAULT_DESIGN);
  });

  it("an invalid link opens the default guitar and flags the notice", () => {
    expect(readStartup(createFakeWindow("#g=estragado", local).win)).toEqual({
      design: INITIAL_DESIGN,
      source: "default",
      isLinkInvalid: true,
    });
  });

  it("ignores a corrupted or blocked save", () => {
    expect(readStartup(createFakeWindow("", { [LOCAL_STORAGE_KEY]: "{" }).win).source).toBe(
      "default",
    );
    const { win } = createFakeWindow();
    blockLocalStorage(win);
    expect(readStartup(win).source).toBe("default");
  });
});

describe("startPersistence", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("saves immediately and updates the URL once per burst", () => {
    const { win, local, location } = createFakeWindow();
    const store = createUseDesign(DEFAULT_DESIGN);
    startPersistence(store, win);
    expect(local).toEqual({});
    store.getState().update({ engravedName: "Lin" });
    store.getState().update({ engravedName: "Link" });
    expect(local[LOCAL_STORAGE_KEY]).toBe(encodeDesign(linkedDesign));
    vi.runAllTimers();
    expect(win.history.replaceState).toHaveBeenCalledTimes(1);
    expect(location.href).toBe(`https://exemplo.test/#g=${encodeDesign(linkedDesign)}`);
  });

  it("writes the pending URL when leaving the page", () => {
    const { win, listeners } = createFakeWindow();
    const store = createUseDesign(DEFAULT_DESIGN);
    startPersistence(store, win);
    store.getState().update({ engravedName: "Ana" });
    listeners.pagehide?.();
    expect(win.history.replaceState).toHaveBeenCalledTimes(1);
  });

  it("fails silently when storage and URL are blocked", () => {
    const { win } = createFakeWindow();
    blockLocalStorage(win);
    vi.mocked(win.history.replaceState).mockImplementation(() => {
      throw new Error("blocked");
    });
    const store = createUseDesign(DEFAULT_DESIGN);
    startPersistence(store, win);
    store.getState().update({ engravedName: "Ana" });
    vi.runAllTimers();
    expect(store.getState().design.engravedName).toBe("Ana");
  });

  it("opens another link pasted in the same tab and ignores an invalid one", () => {
    const { win, location, listeners } = createFakeWindow();
    const store = createUseDesign(DEFAULT_DESIGN);
    startPersistence(store, win);
    location.hash = `#g=${encodeDesign(linkedDesign)}`;
    listeners.hashchange?.();
    expect(store.getState().design).toEqual(linkedDesign);
    location.hash = "#g=estragado";
    listeners.hashchange?.();
    expect(store.getState().design).toEqual(linkedDesign);
    vi.runAllTimers();
    expect(location.href).toBe(`https://exemplo.test/#g=${encodeDesign(linkedDesign)}`);
  });

  it("saves the guitar from a link when asked", () => {
    const { win, local } = createFakeWindow(`#g=${encodeDesign(linkedDesign)}`);
    saveDesign(linkedDesign, win);
    expect(local[LOCAL_STORAGE_KEY]).toBe(encodeDesign(linkedDesign));
    expect(readStartup(createFakeWindow("", local).win)).toMatchObject({ design: linkedDesign });
  });
});
