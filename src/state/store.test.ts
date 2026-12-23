import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { INITIAL_DESIGN, DEFAULT_DESIGN } from "../design/defaults";
import { HISTORY_LIMIT, GROUPING_PAUSE_MS, createUseDesign, useDesign } from "./store";

describe("useDesign", () => {
  let store: ReturnType<typeof createUseDesign>;
  const s = () => store.getState();

  beforeEach(() => {
    vi.useFakeTimers();
    store = createUseDesign(DEFAULT_DESIGN, () => false);
  });
  afterEach(() => vi.useRealTimers());

  it("loads in node, without window, with the initial guitar", () => {
    expect(useDesign.getState().design).toEqual(INITIAL_DESIGN);
  });

  it("undoes and redoes update, paint, replace and randomize", () => {
    s().update({ fill: "hollow" });
    s().paint("strumBar", "lilac");
    s().replace({ ...DEFAULT_DESIGN, engravedName: "Ana" });
    s().randomize();
    const finalDesign = s().design;
    for (let i = 0; i < 4; i++) s().undo();
    expect(s().design).toEqual(DEFAULT_DESIGN);
    expect(s().canUndo).toBe(false);
    for (let i = 0; i < 4; i++) s().redo();
    expect(s().design).toEqual(finalDesign);
    expect(s().canRedo).toBe(false);
  });

  it("changing one of the two colors keeps the parts already switched to the other", () => {
    s().paint("strumBar", "white");
    s().paintRole("primary", "lilac");
    expect(s().design).toMatchObject({ primary: "lilac", colors: { strumBar: "white" } });
    s().undo();
    s().undo();
    expect(s().canUndo).toBe(false);
  });

  it("in the full customization, painting a color role and going back are one step each", () => {
    store = createUseDesign(DEFAULT_DESIGN, () => true);
    s().paint("strumBar", "lilac");
    s().paint("controls", "orange");
    const paintedDesign = s().design;
    s().paintRole("primary", "red");
    expect(s().design).toMatchObject({ primary: "red", colors: {} });
    s().undo();
    expect(s().design).toEqual(paintedDesign);
    s().resetParts();
    expect(s().design.colors).toEqual({});
    s().undo();
    expect(s().design).toEqual(paintedDesign);
  });

  it("a new change discards the redo", () => {
    s().update({ fill: "hollow" });
    s().undo();
    s().update({ primary: "lilac" });
    expect(s().canRedo).toBe(false);
  });

  it("does not record a change with no effect", () => {
    s().update({ primary: DEFAULT_DESIGN.primary, engravedName: undefined });
    s().paint("strumBar", null);
    expect(s().canUndo).toBe(false);
  });

  it("groups typing of the name until there is a pause", () => {
    for (const engravedName of ["A", "An", "Ana"]) s().update({ engravedName });
    vi.advanceTimersByTime(GROUPING_PAUSE_MS);
    s().update({ engravedName: "Ana B" });
    s().undo();
    expect(s().design.engravedName).toBe("Ana");
    s().undo();
    expect(s().design.engravedName).toBe("");
    expect(s().canUndo).toBe(false);
  });

  it("typing and deleting leaves no empty step", () => {
    s().update({ engravedName: "A" });
    s().update({ engravedName: "" });
    expect(s().canUndo).toBe(false);
  });

  it("makes each color a step of its own", () => {
    s().paint("strumBar", "lilac");
    s().paint("strumBar", "orange");
    s().update({ primary: "lilac" });
    s().update({ primary: "black" });
    let steps = 0;
    while (s().canUndo) {
      s().undo();
      steps++;
    }
    expect(steps).toBe(4);
  });

  it("limits the history", () => {
    for (let i = 0; i < HISTORY_LIMIT + 20; i++)
      s().update({ fill: i % 2 === 1 ? "solid" : "hollow" });
    let steps = 0;
    while (s().canUndo) {
      s().undo();
      steps++;
    }
    expect(steps).toBe(HISTORY_LIMIT);
  });

  it("keeps focus out of the history and clears it when the part disappears", () => {
    s().setFocus("whammyBezel");
    expect(s().canUndo).toBe(false);
    s().update({ primary: "lilac" });
    s().undo();
    expect(s().focus).toBe("whammyBezel");
    s().update({ fill: "hollow" });
    expect(s().focus).toBeNull();
  });

  it("the whammy follows the body: solid has one, hollow does not", () => {
    s().setFocus("bodyFront");
    s().update({ fill: "hollow" });
    expect(s().design).toMatchObject({ fill: "hollow", whammy: false });
    expect(s().focus).toBeNull();
    s().update({ fill: "solid" });
    expect(s().design.whammy).toBe(true);
    s().update({ whammy: false });
    expect(s().design).toMatchObject({ fill: "solid", whammy: true });
  });

  it("switching the body keeps the headstock", () => {
    s().update({ body: "marceline" });
    expect(s().design.headstock).toBe("stratocaster");
    s().update({ body: "warlock", headstock: null });
    s().update({ body: "marceline" });
    expect(s().design.headstock).toBeNull();
  });
});
