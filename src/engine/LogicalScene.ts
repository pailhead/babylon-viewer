import { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Node } from "@babylonjs/core/node";
import { isEditableMaterial } from "./materialEditing";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { ElementNode, LogicalTree } from "../state/store";

interface IfcExtras {
  GlobalId?: string;
  IfcType?: string;
  Name?: string;
}

/** glTF `extras` are placed by Babylon at `node.metadata.gltf.extras`. */
function extrasOf(node: Node): IfcExtras {
  const meta = node.metadata as { gltf?: { extras?: IfcExtras } } | null | undefined;
  return meta?.gltf?.extras ?? {};
}

/** Stable id: IFC GlobalId when present, else a uniqueId-based fallback. */
function idOf(node: Node): string {
  return extrasOf(node).GlobalId ?? `node-${node.uniqueId}`;
}

/** Babylon's glTF loader wraps content in synthetic nodes (e.g. "__root__", "Root_YUp");
 *  descend past any wrapper that has no IFC GlobalId. */
function realRoots(roots: Node[]): Node[] {
  return roots.flatMap((n) => {
    if (extrasOf(n).GlobalId) return [n];
    const children = n.getChildren();
    return children.length > 0 ? realRoots(children) : [n];
  });
}

export class LogicalScene {
  readonly tree: LogicalTree;
  private readonly meshById: Map<string, AbstractMesh>;
  private readonly nodeById: Map<string, Node>;
  private isolatedIds: Set<string> | null = null;
  private readonly meshVisibilityBeforeIsolation = new Map<string, boolean>();

  private constructor(tree: LogicalTree, meshById: Map<string, AbstractMesh>, nodeById: Map<string, Node>) {
    this.tree = tree;
    this.meshById = meshById;
    this.nodeById = nodeById;
  }

  static fromContainer(container: AssetContainer): LogicalScene {
    return LogicalScene.fromRoots(container.rootNodes);
  }

  static fromRoots(roots: Node[]): LogicalScene {
    const nodes: Record<string, ElementNode> = {};
    const meshById = new Map<string, AbstractMesh>();
    const nodeById = new Map<string, Node>();

    const visit = (node: Node, parentId: string | null): string => {
      const id = idOf(node);
      const ex = extrasOf(node);
      const childIds = node.getChildren().map((c) => visit(c, id));
      const selectable = node instanceof AbstractMesh && node.getTotalVertices() > 0;
      const hasMaterial = selectable && isEditableMaterial((node as AbstractMesh).material);
      nodes[id] = {
        id,
        name: ex.Name ?? node.name,
        ifcType: ex.IfcType,
        parentId,
        childIds,
        selectable,
        visible: true,
        hasMaterial,
      };
      nodeById.set(id, node);
      if (selectable) meshById.set(id, node as AbstractMesh);
      return id;
    };

    const rootIds = realRoots(roots).map((n) => visit(n, null));
    return new LogicalScene({ rootIds, nodes }, meshById, nodeById);
  }

  meshForId(id: string): AbstractMesh | undefined {
    return this.meshById.get(id);
  }

  idForMesh(mesh: AbstractMesh): string | null {
    const id = idOf(mesh);
    return this.meshById.has(id) ? id : null;
  }

  descendantIds(id: string): string[] {
    const ids: string[] = [];
    const visit = (currentId: string) => {
      const node = this.tree.nodes[currentId];
      if (!node) return;
      ids.push(currentId);
      for (const childId of node.childIds) visit(childId);
    };
    visit(id);
    return ids;
  }

  hideSubtree(id: string): string[] {
    return this.setSubtreeVisible(id, false);
  }

  setSubtreeVisible(id: string, visible: boolean): string[] {
    const ids = this.descendantIds(id);
    for (const nodeId of ids) {
      const node = this.tree.nodes[nodeId];
      if (node) node.visible = visible;
    }
    this.applyEffectiveVisibility();
    return ids;
  }

  setIsolatedSubtrees(ids: string[]): string[] {
    const isolated = new Set<string>();
    for (const id of ids) {
      for (const descendantId of this.descendantIds(id)) isolated.add(descendantId);
    }
    this.isolatedIds = isolated.size > 0 ? isolated : null;
    this.applyEffectiveVisibility();
    return [...isolated];
  }

  clearIsolation(): void {
    this.isolatedIds = null;
    this.applyEffectiveVisibility();
  }

  renameNode(id: string, name: string): boolean {
    const node = this.tree.nodes[id];
    if (!node) return false;
    node.name = name;
    const sceneNode = this.nodeById.get(id);
    if (sceneNode) sceneNode.name = name;
    return true;
  }

  deleteSubtrees(ids: string[]): string[] {
    const removed = new Set<string>();
    for (const id of ids) {
      for (const descendantId of this.descendantIds(id)) removed.add(descendantId);
    }
    if (removed.size === 0) return [];

    const removedIds = [...removed];
    const topIds = removedIds.filter((id) => {
      const parentId = this.tree.nodes[id]?.parentId;
      return !parentId || !removed.has(parentId);
    });

    this.tree.rootIds = this.tree.rootIds.filter((id) => !removed.has(id));
    for (const node of Object.values(this.tree.nodes)) {
      if (removed.has(node.id)) continue;
      node.childIds = node.childIds.filter((id) => !removed.has(id));
    }

    for (const id of topIds) {
      const node = this.nodeById.get(id);
      if (node && !node.isDisposed()) node.dispose();
    }

    for (const id of removedIds) {
      delete this.tree.nodes[id];
      this.meshById.delete(id);
      this.nodeById.delete(id);
      this.isolatedIds?.delete(id);
      this.meshVisibilityBeforeIsolation.delete(id);
    }

    if (this.isolatedIds?.size === 0) this.isolatedIds = null;
    this.applyEffectiveVisibility();
    return removedIds;
  }

  private applyEffectiveVisibility(): void {
    for (const [id, treeNode] of Object.entries(this.tree.nodes)) {
      const node = this.nodeById.get(id);
      if (node && !node.isDisposed()) node.setEnabled(treeNode.visible);
    }

    if (!this.isolatedIds) {
      this.restoreMeshVisibility();
      return;
    }

    for (const [id, mesh] of this.meshById) {
      if (mesh.isDisposed()) continue;
      if (!this.meshVisibilityBeforeIsolation.has(id)) {
        this.meshVisibilityBeforeIsolation.set(id, mesh.isVisible);
      }
      const baseVisible = this.meshVisibilityBeforeIsolation.get(id) ?? true;
      const hierarchyVisible = this.tree.nodes[id]?.visible !== false;
      mesh.isVisible = baseVisible && hierarchyVisible && this.isolatedIds.has(id);
    }
  }

  private restoreMeshVisibility(): void {
    for (const [id, wasVisible] of this.meshVisibilityBeforeIsolation) {
      const mesh = this.meshById.get(id);
      if (mesh && !mesh.isDisposed()) mesh.isVisible = wasVisible;
    }
    this.meshVisibilityBeforeIsolation.clear();
  }

  snapshotTree(): LogicalTree {
    const nodes: Record<string, ElementNode> = {};
    for (const [id, node] of Object.entries(this.tree.nodes)) {
      nodes[id] = { ...node, childIds: [...node.childIds] };
    }
    return { rootIds: [...this.tree.rootIds], nodes };
  }

  dispose(): void {
    this.isolatedIds = null;
    this.meshVisibilityBeforeIsolation.clear();
    this.meshById.clear();
    this.nodeById.clear();
  }
}
