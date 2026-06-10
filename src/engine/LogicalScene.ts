import { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Node } from "@babylonjs/core/node";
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

  private constructor(tree: LogicalTree, meshById: Map<string, AbstractMesh>) {
    this.tree = tree;
    this.meshById = meshById;
  }

  static fromContainer(container: AssetContainer): LogicalScene {
    return LogicalScene.fromRoots(container.rootNodes);
  }

  static fromRoots(roots: Node[]): LogicalScene {
    const nodes: Record<string, ElementNode> = {};
    const meshById = new Map<string, AbstractMesh>();

    const visit = (node: Node, parentId: string | null): string => {
      const id = idOf(node);
      const ex = extrasOf(node);
      const childIds = node.getChildren().map((c) => visit(c, id));
      const selectable = node instanceof AbstractMesh && node.getTotalVertices() > 0;
      nodes[id] = {
        id,
        name: ex.Name ?? node.name,
        ifcType: ex.IfcType,
        parentId,
        childIds,
        selectable,
      };
      if (selectable) meshById.set(id, node as AbstractMesh);
      return id;
    };

    const rootIds = realRoots(roots).map((n) => visit(n, null));
    return new LogicalScene({ rootIds, nodes }, meshById);
  }

  meshForId(id: string): AbstractMesh | undefined {
    return this.meshById.get(id);
  }

  idForMesh(mesh: AbstractMesh): string | null {
    const id = idOf(mesh);
    return this.meshById.has(id) ? id : null;
  }

  dispose(): void {
    this.meshById.clear();
  }
}
