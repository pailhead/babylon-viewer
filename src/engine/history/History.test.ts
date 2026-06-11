import { describe, it, expect, vi } from "vitest";
import { History, type Command } from "./History";

function fakeCommand(label: string, log: string[]): Command {
  return {
    label,
    redo: () => log.push(`redo:${label}`),
    undo: () => log.push(`undo:${label}`),
  };
}

describe("History", () => {
  it("executes a command forward and records it as undoable", () => {
    const log: string[] = [];
    const history = new History();
    history.execute(fakeCommand("A", log));
    expect(log).toEqual(["redo:A"]);
    expect(history.canUndo).toBe(true);
    expect(history.canRedo).toBe(false);
  });

  it("undo reverts and redo re-applies", () => {
    const log: string[] = [];
    const history = new History();
    history.execute(fakeCommand("A", log));
    history.undo();
    expect(log).toEqual(["redo:A", "undo:A"]);
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(true);
    history.redo();
    expect(log).toEqual(["redo:A", "undo:A", "redo:A"]);
    expect(history.canRedo).toBe(false);
  });

  it("push records an already-applied edit without running it", () => {
    const log: string[] = [];
    const history = new History();
    history.push(fakeCommand("A", log));
    expect(log).toEqual([]);
    expect(history.canUndo).toBe(true);
  });

  it("a new edit clears the redo branch", () => {
    const log: string[] = [];
    const history = new History();
    history.execute(fakeCommand("A", log));
    history.undo();
    expect(history.canRedo).toBe(true);
    history.execute(fakeCommand("B", log));
    expect(history.canRedo).toBe(false);
  });

  it("evicts and disposes the oldest command past the limit", () => {
    const disposeA = vi.fn();
    const history = new History(1);
    history.execute({ label: "A", redo: () => {}, undo: () => {}, dispose: disposeA });
    history.execute({ label: "B", redo: () => {}, undo: () => {} });
    expect(disposeA).toHaveBeenCalledOnce();
    expect(history.canUndo).toBe(true);
  });

  it("does NOT dispose commands cleared from the redo branch", () => {
    const disposeA = vi.fn();
    const history = new History();
    history.execute({ label: "A", redo: () => {}, undo: () => {}, dispose: disposeA });
    history.undo();
    history.execute({ label: "B", redo: () => {}, undo: () => {} });
    expect(disposeA).not.toHaveBeenCalled();
  });

  it("reports labels for the next undo/redo and notifies on change", () => {
    const onChange = vi.fn();
    const history = new History(100, onChange);
    history.execute(fakeCommand("Move", []));
    expect(history.state()).toMatchObject({ canUndo: true, canRedo: false, undoLabel: "Move", redoLabel: null });
    history.undo();
    expect(history.state()).toMatchObject({ canUndo: false, canRedo: true, undoLabel: null, redoLabel: "Move" });
    expect(onChange).toHaveBeenCalledTimes(2);
  });
});
