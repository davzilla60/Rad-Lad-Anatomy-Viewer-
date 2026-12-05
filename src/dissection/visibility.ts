// Visibility state with undo/redo. Used for hide/show, isolate and "virtual dissection"
// (layer-by-layer removal). This is a model-visibility demonstration, not a surgical simulation.

export interface VisibilitySnapshot {
  hidden: string[]; // concept ids hidden individually
  isolated: string[] | null; // when set, only these concepts are shown
  systemsOff: string[]; // systems toggled off in the layer panel
}

export interface LayerItem { id: string; depth: number; systems: string[] }

export class VisibilityState {
  hidden = new Set<string>();
  isolated: Set<string> | null = null;
  systemsOff = new Set<string>();
  private undoStack: VisibilitySnapshot[] = [];
  private redoStack: VisibilitySnapshot[] = [];

  constructor(private items: LayerItem[] = [], private onChange: () => void = () => {}) {}

  setItems(items: LayerItem[]) { this.items = items; }

  snapshot(): VisibilitySnapshot {
    return { hidden: [...this.hidden], isolated: this.isolated ? [...this.isolated] : null, systemsOff: [...this.systemsOff] };
  }

  private restore(s: VisibilitySnapshot) {
    this.hidden = new Set(s.hidden);
    this.isolated = s.isolated ? new Set(s.isolated) : null;
    this.systemsOff = new Set(s.systemsOff);
  }

  /** Apply a change as one undoable step. */
  commit(mutator: () => void) {
    const before = this.snapshot();
    mutator();
    if (JSON.stringify(before) === JSON.stringify(this.snapshot())) return;
    this.undoStack.push(before);
    if (this.undoStack.length > 200) this.undoStack.shift();
    this.redoStack = [];
    this.onChange();
  }

  canUndo() { return this.undoStack.length > 0; }
  canRedo() { return this.redoStack.length > 0; }

  undo() {
    const s = this.undoStack.pop();
    if (!s) return;
    this.redoStack.push(this.snapshot());
    this.restore(s);
    this.onChange();
  }

  redo() {
    const s = this.redoStack.pop();
    if (!s) return;
    this.undoStack.push(this.snapshot());
    this.restore(s);
    this.onChange();
  }

  isVisible(item: LayerItem): boolean {
    if (this.hidden.has(item.id)) return false;
    if (this.isolated && !this.isolated.has(item.id)) return false;
    if (item.systems.length && item.systems.every((s) => this.systemsOff.has(s))) return false;
    return true;
  }

  visibleItems(): LayerItem[] { return this.items.filter((i) => this.isVisible(i)); }

  hide(ids: string[]) { this.commit(() => ids.forEach((id) => this.hidden.add(id))); }
  show(ids: string[]) { this.commit(() => ids.forEach((id) => this.hidden.delete(id))); }
  isolate(ids: string[]) { this.commit(() => { this.isolated = new Set(ids); }); }
  clearIsolation() { this.commit(() => { this.isolated = null; }); }
  setSystem(system: string, on: boolean) { this.commit(() => (on ? this.systemsOff.delete(system) : this.systemsOff.add(system))); }

  /** Dissection: remove the most superficial visible layer (lowest depth). */
  removeOuterLayer(): number | null {
    const vis = this.visibleItems();
    if (!vis.length) return null;
    const depth = Math.min(...vis.map((i) => i.depth));
    const ids = vis.filter((i) => i.depth === depth).map((i) => i.id);
    if (vis.length === ids.length) return null; // never remove the last remaining layer
    this.hide(ids);
    return depth;
  }

  /** Dissection: restore the most recently removed layer (the deepest of the hidden layers). */
  restoreLayer(): number | null {
    const hiddenItems = this.items.filter((i) => this.hidden.has(i.id));
    if (!hiddenItems.length) return null;
    const depth = Math.max(...hiddenItems.map((i) => i.depth));
    this.show(hiddenItems.filter((i) => i.depth === depth).map((i) => i.id));
    return depth;
  }

  reset() {
    this.commit(() => { this.hidden.clear(); this.isolated = null; this.systemsOff.clear(); });
  }
}
