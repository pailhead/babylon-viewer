/** One reversible edit. `redo` is also the initial forward action for `execute`. */
export interface Command {
  readonly label: string;
  /** Nodes to (re)select when this command's effect is shown, filtered to those
   *  still present, by the Viewer. Optional; the stack itself never reads it. */
  readonly affectedIds?: string[];
  undo(): void;
  redo(): void;
  /** Called ONLY when evicted from the bottom of the undo stack (too old to undo).
   *  Frees resources retained for a possible undo (e.g. soft-deleted nodes). Never
   *  called for redo-branch commands, whose retained state is live in the scene. */
  dispose?(): void;
}

export interface HistoryState {
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
}

export const DEFAULT_HISTORY_LIMIT = 100;

/** A two-stack undo/redo command store. */
export class History {
  private undoStack: Command[] = [];
  private redoStack: Command[] = [];

  constructor(
    private readonly limit: number = DEFAULT_HISTORY_LIMIT,
    private readonly onChange?: (state: HistoryState) => void,
  ) {}

  /** Run a fresh edit forward, then record it. */
  execute(command: Command): void {
    command.redo();
    this.record(command);
  }

  /** Record an edit the caller already applied (e.g. a finished gizmo drag). */
  push(command: Command): void {
    this.record(command);
  }

  private record(command: Command): void {
    this.undoStack.push(command);
    // A new edit invalidates the redo branch. Do NOT dispose those commands: a
    // soft-delete sitting in redo has its nodes live in the scene.
    this.redoStack = [];
    while (this.undoStack.length > this.limit) {
      this.undoStack.shift()?.dispose?.();
    }
    this.emit();
  }

  undo(): Command | null {
    const command = this.undoStack.pop();
    if (!command) return null;
    command.undo();
    this.redoStack.push(command);
    this.emit();
    return command;
  }

  redo(): Command | null {
    const command = this.redoStack.pop();
    if (!command) return null;
    command.redo();
    this.undoStack.push(command);
    this.emit();
    return command;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  state(): HistoryState {
    const top = this.undoStack[this.undoStack.length - 1];
    const next = this.redoStack[this.redoStack.length - 1];
    return {
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      undoLabel: top?.label ?? null,
      redoLabel: next?.label ?? null,
    };
  }

  /** Drop all history. Used on model load/teardown, where the scene (and any
   *  retained nodes) is disposed separately — so we release references only. */
  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
    this.emit();
  }

  private emit(): void {
    this.onChange?.(this.state());
  }
}
