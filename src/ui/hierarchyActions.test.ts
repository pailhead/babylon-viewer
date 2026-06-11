import { describe, expect, it, vi } from "vitest";
import type { LogicalTree } from "../state/store";
import {
  applyHierarchyDelete,
  applyHierarchyHide,
  applyHierarchyVisibilityChange,
  commitHierarchyRename,
  confirmHierarchyDelete,
  deleteConfirmationMessage,
  isEditableTarget,
} from "./hierarchyActions";

const tree: LogicalTree = {
  rootIds: ["wall", "slab"],
  nodes: {
    wall: {
      id: "wall",
      name: "Wall",
      parentId: null,
      childIds: [],
      selectable: true,
      visible: true,
    },
    slab: {
      id: "slab",
      name: "Slab",
      parentId: null,
      childIds: [],
      selectable: true,
      visible: true,
    },
  },
};

describe("hierarchy action helpers", () => {
  it("builds single and multi-delete confirmation copy", () => {
    expect(deleteConfirmationMessage(tree, ["wall"])).toBe(
      'Delete "Wall" and its descendants? This cannot be undone.',
    );
    expect(deleteConfirmationMessage(tree, ["wall", "slab"])).toBe(
      "Delete 2 selected hierarchy items and their descendants? This cannot be undone.",
    );
  });

  it("confirms only when there are ids to delete", () => {
    const confirm = vi.fn(() => true);

    expect(confirmHierarchyDelete(confirm, tree, [])).toBe(false);
    expect(confirm).not.toHaveBeenCalled();

    expect(confirmHierarchyDelete(confirm, tree, ["wall"])).toBe(true);
    expect(confirm).toHaveBeenCalledWith('Delete "Wall" and its descendants? This cannot be undone.');
  });

  it("detects editable keyboard targets", () => {
    expect(isEditableTarget({ tagName: "INPUT" } as HTMLElement)).toBe(true);
    expect(isEditableTarget({ tagName: "TEXTAREA" } as HTMLElement)).toBe(true);
    expect(isEditableTarget({ tagName: "DIV", isContentEditable: true } as HTMLElement)).toBe(true);
    expect(isEditableTarget({ tagName: "BUTTON" } as HTMLElement)).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });

  it("applies hide and prunes affected ids", () => {
    const hideSubtree = vi.fn(() => ["wall", "opening"]);
    const pruneSelection = vi.fn();
    const markDirty = vi.fn();

    expect(applyHierarchyHide(hideSubtree, pruneSelection, "wall", markDirty)).toEqual(["wall", "opening"]);
    expect(hideSubtree).toHaveBeenCalledWith("wall");
    expect(pruneSelection).toHaveBeenCalledWith(["wall", "opening"]);
    expect(markDirty).toHaveBeenCalledOnce();
  });

  it("applies visibility changes and only prunes when hiding", () => {
    const setSubtreeVisible = vi.fn(() => ["wall", "opening"]);
    const pruneSelection = vi.fn();
    const markDirty = vi.fn();

    expect(applyHierarchyVisibilityChange(setSubtreeVisible, pruneSelection, "wall", false, markDirty)).toEqual([
      "wall",
      "opening",
    ]);
    expect(setSubtreeVisible).toHaveBeenCalledWith("wall", false);
    expect(pruneSelection).toHaveBeenCalledWith(["wall", "opening"]);
    expect(markDirty).toHaveBeenCalledOnce();

    setSubtreeVisible.mockClear();
    pruneSelection.mockClear();
    markDirty.mockClear();
    expect(applyHierarchyVisibilityChange(setSubtreeVisible, pruneSelection, "wall", true, markDirty)).toEqual([
      "wall",
      "opening",
    ]);
    expect(setSubtreeVisible).toHaveBeenCalledWith("wall", true);
    expect(pruneSelection).not.toHaveBeenCalled();
    expect(markDirty).toHaveBeenCalledOnce();
  });

  it("applies confirmed delete and skips canceled delete", () => {
    const deleteSubtrees = vi.fn(() => ["wall", "opening"]);
    const pruneSelection = vi.fn();
    const markDirty = vi.fn();

    expect(
      applyHierarchyDelete(() => true, tree, deleteSubtrees, pruneSelection, ["wall"], markDirty),
    ).toEqual(["wall", "opening"]);
    expect(deleteSubtrees).toHaveBeenCalledWith(["wall"]);
    expect(pruneSelection).toHaveBeenCalledWith(["wall", "opening"]);
    expect(markDirty).toHaveBeenCalledOnce();

    deleteSubtrees.mockClear();
    pruneSelection.mockClear();
    markDirty.mockClear();
    expect(
      applyHierarchyDelete(() => false, tree, deleteSubtrees, pruneSelection, ["wall"], markDirty),
    ).toEqual([]);
    expect(deleteSubtrees).not.toHaveBeenCalled();
    expect(pruneSelection).not.toHaveBeenCalled();
    expect(markDirty).not.toHaveBeenCalled();
  });

  it("commits trimmed hierarchy renames and marks dirty only when changed", () => {
    const rename = vi.fn(() => true);
    const markDirty = vi.fn();

    expect(commitHierarchyRename(rename, markDirty, "wall", "Wall", "  Renamed Wall  ")).toBe(true);
    expect(rename).toHaveBeenCalledWith("wall", "Renamed Wall");
    expect(markDirty).toHaveBeenCalledOnce();

    rename.mockClear();
    markDirty.mockClear();
    expect(commitHierarchyRename(rename, markDirty, "wall", "Wall", " Wall ")).toBe(false);
    expect(commitHierarchyRename(rename, markDirty, "wall", "Wall", "   ")).toBe(false);
    expect(rename).not.toHaveBeenCalled();
    expect(markDirty).not.toHaveBeenCalled();
  });

  it("does not mark dirty when a hierarchy action changes no ids", () => {
    const markDirty = vi.fn();

    expect(applyHierarchyHide(() => [], vi.fn(), "wall", markDirty)).toEqual([]);
    expect(markDirty).not.toHaveBeenCalled();

    expect(applyHierarchyVisibilityChange(() => [], vi.fn(), "wall", false, markDirty)).toEqual([]);
    expect(markDirty).not.toHaveBeenCalled();

    expect(applyHierarchyDelete(() => true, tree, () => [], vi.fn(), ["wall"], markDirty)).toEqual([]);
    expect(markDirty).not.toHaveBeenCalled();
  });
});
