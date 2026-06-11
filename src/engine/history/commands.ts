import type { LogicalScene, RemovedRecord } from "../LogicalScene";
import type { Command } from "./History";

/** Show/hide a hierarchy subtree. Wraps LogicalScene.setSubtreeVisible. */
export class VisibilityCommand implements Command {
  readonly label: string;
  readonly affectedIds: string[];

  constructor(
    private readonly logical: LogicalScene,
    private readonly id: string,
    private readonly visible: boolean,
    label: string,
  ) {
    this.label = label;
    this.affectedIds = [id];
  }

  redo(): void {
    this.logical.setSubtreeVisible(this.id, this.visible);
  }

  undo(): void {
    this.logical.setSubtreeVisible(this.id, !this.visible);
  }
}

/** Soft-delete a set of subtrees. redo detaches+retains; undo restores; dispose
 *  (eviction only) performs the real Babylon dispose. */
export class DeleteCommand implements Command {
  private record: RemovedRecord | null = null;

  constructor(
    private readonly logical: LogicalScene,
    private readonly ids: string[],
    readonly label: string,
  ) {}

  redo(): void {
    this.record = this.logical.detachSubtrees(this.ids);
  }

  undo(): void {
    if (this.record) this.logical.restoreSubtrees(this.record);
  }

  dispose(): void {
    if (this.record) this.logical.disposeRemoved(this.record);
  }

  /** Top-level ids the user asked to delete, for re-selection on undo. */
  get affectedIds(): string[] {
    return this.ids;
  }
}
