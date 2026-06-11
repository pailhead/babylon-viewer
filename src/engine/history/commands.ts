import type { LogicalScene } from "../LogicalScene";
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
