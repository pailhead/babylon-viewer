import { describe, expect, it, vi } from "vitest";
import type { LogicalTree } from "../state/store";
import {
  applyHierarchyDelete,
  applyHierarchyHide,
  applyHierarchyVisibilityChange,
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

    expect(applyHierarchyHide(hideSubtree, pruneSelection, "wall")).toEqual(["wall", "opening"]);
    expect(hideSubtree).toHaveBeenCalledWith("wall");
    expect(pruneSelection).toHaveBeenCalledWith(["wall", "opening"]);
  });

  it("applies visibility changes and only prunes when hiding", () => {
    const setSubtreeVisible = vi.fn(() => ["wall", "opening"]);
    const pruneSelection = vi.fn();

    expect(applyHierarchyVisibilityChange(setSubtreeVisible, pruneSelection, "wall", false)).toEqual([
      "wall",
      "opening",
    ]);
    expect(setSubtreeVisible).toHaveBeenCalledWith("wall", false);
    expect(pruneSelection).toHaveBeenCalledWith(["wall", "opening"]);

    setSubtreeVisible.mockClear();
    pruneSelection.mockClear();
    expect(applyHierarchyVisibilityChange(setSubtreeVisible, pruneSelection, "wall", true)).toEqual([
      "wall",
      "opening",
    ]);
    expect(setSubtreeVisible).toHaveBeenCalledWith("wall", true);
    expect(pruneSelection).not.toHaveBeenCalled();
  });

  it("applies confirmed delete and skips canceled delete", () => {
    const deleteSubtrees = vi.fn(() => ["wall", "opening"]);
    const pruneSelection = vi.fn();

    expect(
      applyHierarchyDelete(() => true, tree, deleteSubtrees, pruneSelection, ["wall"]),
    ).toEqual(["wall", "opening"]);
    expect(deleteSubtrees).toHaveBeenCalledWith(["wall"]);
    expect(pruneSelection).toHaveBeenCalledWith(["wall", "opening"]);

    deleteSubtrees.mockClear();
    pruneSelection.mockClear();
    expect(
      applyHierarchyDelete(() => false, tree, deleteSubtrees, pruneSelection, ["wall"]),
    ).toEqual([]);
    expect(deleteSubtrees).not.toHaveBeenCalled();
    expect(pruneSelection).not.toHaveBeenCalled();
  });
});
