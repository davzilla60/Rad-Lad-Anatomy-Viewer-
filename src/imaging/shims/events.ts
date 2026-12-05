// Minimal browser stand-in for Node's built-in "events" module.
// Why: Cornerstone3D imports vtk.js XML readers (for surface meshes), which load xmlbuilder2, which does
// `class X extends require("events").EventEmitter` at module load. Browsers have no "events" module, so the
// class extends `undefined` and the whole imaging bundle fails to load. The viewer never builds XML; this shim only
// has to be a working class. Aliased in vite.config.ts.
type Listener = (...args: unknown[]) => void;

export class EventEmitter {
  private _l = new Map<string | symbol, Listener[]>();
  on(e: string | symbol, f: Listener) { this._l.set(e, [...(this._l.get(e) ?? []), f]); return this; }
  addListener(e: string | symbol, f: Listener) { return this.on(e, f); }
  once(e: string | symbol, f: Listener) { const w: Listener = (...a) => { this.off(e, w); f(...a); }; return this.on(e, w); }
  off(e: string | symbol, f: Listener) { this._l.set(e, (this._l.get(e) ?? []).filter((x) => x !== f)); return this; }
  removeListener(e: string | symbol, f: Listener) { return this.off(e, f); }
  removeAllListeners(e?: string | symbol) { if (e === undefined) this._l.clear(); else this._l.delete(e); return this; }
  emit(e: string | symbol, ...a: unknown[]) { const ls = this._l.get(e) ?? []; ls.forEach((f) => f(...a)); return ls.length > 0; }
  listenerCount(e: string | symbol) { return (this._l.get(e) ?? []).length; }
}

export default EventEmitter;
