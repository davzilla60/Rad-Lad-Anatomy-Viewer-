// Reusable Three.js viewer: one engine for the full-body hub and every regional/systemic view.
// It knows nothing about anatomy: callers address meshes by glTF node name.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { turnOutwards } from "./winding";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { placeLabels } from "../ui/label-layout";
import type { PlaneName, ViewName } from "../core/types";

export const VIEW_DIRECTIONS: Record<ViewName, THREE.Vector3> = {
  // glTF frame of the reference body: +Y superior, +Z anterior, +X subject's left.
  anterior: new THREE.Vector3(0, 0, 1),
  posterior: new THREE.Vector3(0, 0, -1),
  left: new THREE.Vector3(1, 0, 0),
  right: new THREE.Vector3(-1, 0, 0),
  superior: new THREE.Vector3(0, 1, 0.0001),
  inferior: new THREE.Vector3(0, -1, 0.0001),
};

interface NodeEntry {
  root: THREE.Object3D;
  meshes: THREE.Mesh[];
  baseColours: THREE.Color[][];
  caps: THREE.Mesh[];
  /** Bones only: true cut surfaces (see addBoneCut). */
  cuts: BoneCut[];
  opacity: number;
  visible: boolean;
}

const SVG = "http://www.w3.org/2000/svg";
const VIEW_BAR_HEIGHT = 56; // the row of view buttons over the bottom of the model

/**
 * `along`: a long thin structure (a nerve), whose label should sit on the part of it that is in view.
 * `at`: a fixed point on the structure (a bony landmark), in model coordinates.
 */
interface LabelRequest { node: string; text: string; along?: boolean; at?: [number, number, number]; onClick?: () => void }
interface ViewLabel {
  el: HTMLButtonElement; line: SVGLineElement; dot: SVGCircleElement;
  anchor: THREE.Vector3; along?: THREE.Vector3[]; w: number; h: number; slot?: number;
}

export interface ClipSpec { plane: PlaneName; position: number; flip: boolean; tilt: number }

export class AnatomyViewer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  private labelLayer = document.createElement("div");
  private labelLines = document.createElementNS(SVG, "svg");
  private model: THREE.Group | null = null;
  private nodes = new Map<string, NodeEntry>();
  private labelItems: LabelRequest[] = [];
  private labels: ViewLabel[] = [];
  private labelTimer = 0;
  private repickLabels = false;
  private highlight = new Set<string>();
  private hover = new Set<string>();
  private clipPlane: THREE.Plane | null = null;
  private sectionFill = true;
  /** Fill cut bones solid. Off for the head, where the air sinuses lie inside the bones and must stay in view. */
  solidBones = true;
  private needsRender = true;
  private raf = 0;
  private resizeObs: ResizeObserver;
  private bounds = new THREE.Box3();
  /** Flat faces of cut bones; kept out of the model so they never count towards its size. */
  private cutFaces = new THREE.Group();
  highlightColour = new THREE.Color("#72da7a");
  hoverColour = new THREE.Color("#b8f0bc");

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ stencil: true, antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.localClippingEnabled = true;
    this.renderer.domElement.setAttribute("aria-hidden", "true");
    container.appendChild(this.renderer.domElement);

    this.labelLayer.className = "label-layer";
    this.labelLines.setAttribute("aria-hidden", "true");
    this.labelLayer.appendChild(this.labelLines);
    container.appendChild(this.labelLayer);

    this.camera = new THREE.PerspectiveCamera(35, 1, 0.001, 50);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.screenSpacePanning = true;
    this.controls.addEventListener("change", () => this.invalidate());

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a80, 1.4));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(0.4, 0.6, 1);
    // The target rides with the camera too; otherwise the light aims at the world
    // origin (the feet) and close-ups higher up the body come out dark.
    this.camera.add(key, key.target);
    this.scene.add(this.camera, this.cutFaces);

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(container);
    this.resize();
    this.loop();
  }

  invalidate() { this.needsRender = true; }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const moved = this.controls.update();
    if (moved || this.needsRender) {
      this.needsRender = false;
      this.renderer.render(this.scene, this.camera);
      this.layoutLabels();
    }
  };

  private resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.invalidate();
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.resizeObs.disconnect();
    this.clearModel();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    clearTimeout(this.labelTimer);
    this.labelLayer.remove();
  }

  clearModel() {
    this.setLabels([]);
    if (this.model) {
      this.scene.remove(this.model);
      this.model.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
        }
      });
    }
    for (const n of this.nodes.values()) for (const c of n.cuts) (c.face.material as THREE.Material).dispose();
    this.cutFaces.clear();
    this.model = null;
    this.nodes.clear();
    this.highlight.clear();
    this.hover.clear();
    this.invalidate();
  }

  async load(url: string, onProgress?: (fraction: number) => void): Promise<string[]> {
    this.clearModel();
    const loader = new GLTFLoader();
    const gltf = url.endsWith(".b64.json")
      ? await loader.parseAsync(await fetchBase64Model(url, onProgress), "")
      : await loader.loadAsync(url, (e) => {
        if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total);
      });
    this.model = gltf.scene;
    this.scene.add(this.model);
    let cutOrder = 1;
    for (const child of [...this.model.children]) {
      // GLTFLoader sanitises node names; the exact source name is kept in glTF extras.
      const key = (child.userData.source_object as string | undefined) ?? child.name;
      const meshes: THREE.Mesh[] = [];
      child.traverse((o) => { if (o instanceof THREE.Mesh) meshes.push(o); });
      turnOutwards(meshes.map((m) => m.geometry));
      const baseColours: THREE.Color[][] = [];
      const caps: THREE.Mesh[] = [];
      const cuts: BoneCut[] = [];
      for (const m of meshes) {
        // Own material per mesh so highlight/opacity/clipping are independent.
        const mats = (Array.isArray(m.material) ? m.material : [m.material]).map((mat) => {
          const c = (mat as THREE.MeshStandardMaterial).clone();
          c.metalness = 0;
          c.roughness = 0.65;
          return c;
        });
        m.material = Array.isArray(m.material) ? mats : mats[0];
        baseColours.push(mats.map((x) => x.color.clone()));
        m.userData.node = key;
        // Back-face "section fill" for clipped closed surfaces (approximate section display).
        const cap = new THREE.Mesh(
          m.geometry,
          new THREE.MeshBasicMaterial({ color: mats[0].color.clone().multiplyScalar(0.72), side: THREE.BackSide }),
        );
        cap.visible = false;
        cap.raycast = () => {};
        m.add(cap);
        caps.push(cap);
        if (mats[0].name === BONE_MATERIAL) {
          const cut = addBoneCut(m, mats[0].color, cutOrder++);
          this.cutFaces.add(cut.face);
          cuts.push(cut);
        }
      }
      this.nodes.set(key, { root: child, meshes, baseColours, caps, cuts, opacity: 1, visible: true });
    }
    this.model.updateMatrixWorld(true);
    this.bounds.setFromObject(this.model);
    this.applyClipping();
    this.invalidate();
    return [...this.nodes.keys()];
  }

  hasNode(name: string) { return this.nodes.has(name); }
  nodeNames() { return [...this.nodes.keys()]; }

  setVisible(name: string, visible: boolean) {
    const n = this.nodes.get(name);
    if (!n || n.visible === visible) return;
    n.visible = visible;
    n.root.visible = visible;
    this.placeCuts(n);
    this.invalidate();
  }

  isVisible(name: string) { return this.nodes.get(name)?.visible ?? false; }

  setOpacity(name: string, opacity: number) {
    const n = this.nodes.get(name);
    if (!n) return;
    n.opacity = opacity;
    this.placeCuts(n);
    for (const m of n.meshes) {
      for (const mat of this.mats(m)) {
        mat.transparent = opacity < 0.999;
        mat.opacity = opacity;
        mat.depthWrite = opacity >= 0.999;
      }
    }
    this.invalidate();
  }

  getOpacity(name: string) { return this.nodes.get(name)?.opacity ?? 1; }

  setHighlighted(names: string[]) { this.highlight = new Set(names); this.recolour(); }
  setHovered(names: string[]) {
    const next = new Set(names);
    if (next.size === this.hover.size && [...next].every((n) => this.hover.has(n))) return;
    this.hover = next;
    this.recolour();
  }

  /** Override base colours (e.g. hub regions coloured by status). */
  setBaseColour(name: string, colour: THREE.ColorRepresentation) {
    const n = this.nodes.get(name);
    if (!n) return;
    n.baseColours = n.baseColours.map((arr) => arr.map(() => new THREE.Color(colour)));
    this.recolour();
  }

  private mats(m: THREE.Mesh): THREE.MeshStandardMaterial[] {
    return (Array.isArray(m.material) ? m.material : [m.material]) as THREE.MeshStandardMaterial[];
  }

  private recolour() {
    for (const [name, n] of this.nodes) {
      const tint = this.highlight.has(name) ? this.highlightColour : this.hover.has(name) ? this.hoverColour : null;
      n.meshes.forEach((m, i) => this.mats(m).forEach((mat, j) => {
        const base = n.baseColours[i][j];
        mat.color.copy(tint ? base.clone().lerp(tint, this.highlight.has(name) ? 0.75 : 0.45) : base);
        mat.emissive.set(tint && this.highlight.has(name) ? 0x1d4a20 : 0x000000);
      }));
    }
    this.invalidate();
  }

  boxOf(names: string[]): THREE.Box3 {
    const box = new THREE.Box3();
    for (const name of names) {
      const n = this.nodes.get(name);
      if (n) box.expandByObject(n.root);
    }
    return box;
  }

  modelBounds() { return this.bounds.clone(); }

  /** Frame the given nodes (or everything visible) from a standard view. */
  frame(names: string[] | null, view?: ViewName, animate = false, minRadius = 0.03) {
    const list = names?.length ? names : [...this.nodes.entries()].filter(([, n]) => n.visible).map(([k]) => k);
    const box = this.boxOf(list);
    if (box.isEmpty()) return;
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    sphere.radius = Math.max(sphere.radius, minRadius); // keep some anatomical context around small structures
    const dir = view ? VIEW_DIRECTIONS[view].clone().normalize()
      : this.camera.position.clone().sub(this.controls.target).normalize();
    const fov = THREE.MathUtils.degToRad(this.camera.fov);
    const fit = Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * this.camera.aspect));
    const dist = (sphere.radius / Math.sin(fit / 2)) * 1.08;
    const target = sphere.center;
    const pos = target.clone().addScaledVector(dir, dist);
    this.camera.near = Math.max(dist / 200, 0.0005);
    this.camera.far = dist * 20;
    this.camera.updateProjectionMatrix();
    if (!animate) {
      this.controls.target.copy(target);
      this.camera.position.copy(pos);
      this.controls.update();
      this.repickLabels = true;
      this.invalidate();
      return;
    }
    const fromT = this.controls.target.clone();
    const fromP = this.camera.position.clone();
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / 450);
      const e = 1 - Math.pow(1 - k, 3);
      this.controls.target.lerpVectors(fromT, target, e);
      this.camera.position.lerpVectors(fromP, pos, e);
      this.repickLabels = k === 1;
      this.invalidate();
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  setView(view: ViewName) {
    const dist = this.camera.position.distanceTo(this.controls.target);
    this.camera.position.copy(this.controls.target).addScaledVector(VIEW_DIRECTIONS[view].clone().normalize(), dist);
    this.controls.update();
    this.repickLabels = true;
    this.invalidate();
  }

  currentView(): ViewName {
    const d = this.camera.position.clone().sub(this.controls.target).normalize();
    let best: ViewName = "anterior";
    let bestDot = -2;
    for (const [k, v] of Object.entries(VIEW_DIRECTIONS)) {
      const dot = d.dot(v.clone().normalize());
      if (dot > bestDot) { bestDot = dot; best = k as ViewName; }
    }
    return best;
  }

  /** Name of the visible node under the pointer, respecting the cutting plane. */
  pick(clientX: number, clientY: number): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    const targets: THREE.Mesh[] = [];
    for (const n of this.nodes.values()) if (n.visible && n.opacity > 0.05) targets.push(...n.meshes);
    for (const hit of ray.intersectObjects(targets, false)) {
      if (this.clipPlane && this.clipPlane.distanceToPoint(hit.point) < 0) continue;
      return hit.object.userData.node as string;
    }
    return null;
  }

  // ---- Cutting planes -------------------------------------------------------------------

  planeFor(spec: ClipSpec): THREE.Plane {
    const b = this.bounds;
    const axis = spec.plane === "sagittal" ? "x" : spec.plane === "coronal" ? "z" : "y";
    const normal = new THREE.Vector3(axis === "x" ? 1 : 0, axis === "y" ? 1 : 0, axis === "z" ? 1 : 0);
    if (spec.plane === "oblique") normal.applyAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(spec.tilt));
    const centre = b.getCenter(new THREE.Vector3());
    const lo = b.min[axis], hi = b.max[axis];
    const point = centre.clone();
    point[axis] = lo + (hi - lo) * spec.position;
    // Keep the part on the plane's positive side; "flip" keeps the other side.
    const n = spec.flip ? normal.clone() : normal.clone().negate();
    return new THREE.Plane().setFromNormalAndCoplanarPoint(n, point);
  }

  setClip(spec: ClipSpec | null, sectionFill = this.sectionFill) {
    this.clipPlane = spec ? this.planeFor(spec) : null;
    this.sectionFill = sectionFill;
    this.applyClipping();
  }

  private applyClipping() {
    const planes = this.clipPlane ? [this.clipPlane] : [];
    for (const n of this.nodes.values()) {
      for (const m of n.meshes) for (const mat of this.mats(m)) {
        mat.clippingPlanes = planes;
        mat.side = this.clipPlane ? THREE.DoubleSide : THREE.FrontSide;
        mat.needsUpdate = true;
      }
      for (const c of n.caps) {
        const mat = c.material as THREE.MeshBasicMaterial;
        mat.clippingPlanes = planes;
        mat.needsUpdate = true;
        c.visible = !!this.clipPlane && this.sectionFill;
      }
      this.placeCuts(n);
    }
    // Label points depend on the cut; wait for a dragged slider to pause.
    clearTimeout(this.labelTimer);
    if (this.labelItems.length) this.labelTimer = window.setTimeout(() => this.buildLabels(), 80);
    this.invalidate();
  }

  /** Lay each bone's filled face on the cutting plane. See-through bones keep the plain back-face fill. */
  private placeCuts(n: NodeEntry) {
    const plane = this.clipPlane;
    for (const c of n.cuts) {
      const on = !!plane && this.sectionFill && this.solidBones && n.visible && n.opacity >= 0.999 && plane.intersectsBox(c.box);
      for (const o of c.count) { o.visible = on; (o.material as THREE.Material).clippingPlanes = plane ? [plane] : []; }
      c.face.visible = on;
      if (!on || !plane) continue;
      plane.projectPoint(c.box.getCenter(new THREE.Vector3()), c.face.position);
      c.face.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), plane.normal);
      c.face.scale.setScalar(c.box.getSize(new THREE.Vector3()).length() * 1.1);
    }
  }

  /** Nodes whose surface actually crosses the cutting plane (vertices on both sides). */
  intersectedNodes(): string[] {
    const plane = this.clipPlane;
    if (!plane) return [];
    const out: string[] = [];
    const v = new THREE.Vector3();
    for (const [name, n] of this.nodes) {
      if (!n.visible) continue;
      const box = this.boxOf([name]);
      if (!plane.intersectsBox(box)) continue;
      let pos = false, neg = false;
      outer: for (const m of n.meshes) {
        const attr = m.geometry.getAttribute("position");
        const stride = Math.max(1, Math.floor(attr.count / 2000));
        for (let i = 0; i < attr.count; i += stride) {
          v.fromBufferAttribute(attr, i).applyMatrix4(m.matrixWorld);
          const d = plane.distanceToPoint(v);
          if (d > 0) pos = true; else if (d < 0) neg = true;
          if (pos && neg) break outer;
        }
      }
      if (pos && neg) out.push(name);
    }
    return out;
  }

  // ---- Labels -----------------------------------------------------------------------------

  setLabels(items: LabelRequest[]) {
    this.labelItems = items;
    this.buildLabels();
  }

  private buildLabels() {
    clearTimeout(this.labelTimer);
    for (const l of this.labels) { l.el.remove(); l.line.remove(); l.dot.remove(); }
    this.labels = [];
    for (const it of this.labelItems) {
      const n = this.nodes.get(it.node);
      if (!n || !n.visible) continue;
      const along = it.along ? this.pointsAlong(n) : undefined;
      const anchor = it.at ? new THREE.Vector3(...it.at) : along ? along[0]?.clone() : this.labelAnchor(it.node, n);
      if (!anchor || (it.at && this.clipPlane && this.clipPlane.distanceToPoint(anchor) <= 0)) continue;
      const el = document.createElement("button");
      el.type = "button";
      el.className = "anat-label";
      el.textContent = it.text;
      if (it.onClick) el.addEventListener("click", (e) => { e.stopPropagation(); it.onClick!(); });
      const line = document.createElementNS(SVG, "line"), dot = document.createElementNS(SVG, "circle");
      dot.setAttribute("r", "3.5");
      this.labelLines.append(line, dot);
      this.labelLayer.appendChild(el);
      this.labels.push({ el, line, dot, anchor, along, w: el.offsetWidth, h: el.offsetHeight });
    }
    this.repickLabels = true;
    this.invalidate();
  }

  /** Up to about 300 points on a structure, leaving out what the cutting plane removes. */
  private pointsAlong(n: NodeEntry): THREE.Vector3[] {
    const out: THREE.Vector3[] = [];
    const total = n.meshes.reduce((sum, m) => sum + m.geometry.getAttribute("position").count, 0);
    const stride = Math.max(1, Math.floor(total / 300));
    for (const m of n.meshes) {
      const pos = m.geometry.getAttribute("position");
      for (let i = 0; i < pos.count; i += stride) {
        const v = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        if (!this.clipPlane || this.clipPlane.distanceToPoint(v) > 0) out.push(v);
      }
    }
    return out;
  }

  /** Move a long structure's label point to the middle of the part that is in view. */
  private pickPointInView(l: ViewLabel) {
    const seen = l.along!.map((v) => ({ v, p: v.clone().project(this.camera) }))
      .filter(({ p }) => Math.abs(p.x) < 0.9 && p.y < 0.9 && p.y > -0.7 && Math.abs(p.z) < 1);
    if (!seen.length) return;
    const x = seen.reduce((sum, s) => sum + s.p.x, 0) / seen.length, y = seen.reduce((sum, s) => sum + s.p.y, 0) / seen.length;
    const off = (s: (typeof seen)[number]) => Math.hypot(s.p.x - x, s.p.y - y);
    l.anchor.copy(seen.reduce((a, b) => (off(b) < off(a) ? b : a)).v);
  }

  /**
   * Where a structure's label points: its centre or, when the cutting plane goes through it, the middle of its cut
   * edge. Null when the cut removes the structure or leaves it hidden behind the cut surface.
   */
  private labelAnchor(name: string, n: NodeEntry): THREE.Vector3 | null {
    const box = this.boxOf([name]);
    const centre = box.getCenter(new THREE.Vector3());
    const plane = this.clipPlane;
    if (!plane) return centre;
    const sum = new THREE.Vector3(), v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], p = new THREE.Vector3();
    let weight = 0, kept = false;
    for (const m of n.meshes) {
      const pos = m.geometry.getAttribute("position"), idx = m.geometry.getIndex();
      const count = idx ? idx.count : pos.count;
      if (!plane.intersectsBox(box)) { kept ||= plane.distanceToPoint(centre) > 0; continue; }
      for (let t = 0; t + 2 < count; t += 3) {
        const d = v.map((q, c) => plane.distanceToPoint(q.fromBufferAttribute(pos, idx ? idx.getX(t + c) : t + c).applyMatrix4(m.matrixWorld)));
        if (d[0] > 0 || d[1] > 0 || d[2] > 0) kept = true;
        const cut: THREE.Vector3[] = [];
        for (let a = 0; a < 3; a++) {
          const b = (a + 1) % 3;
          if (d[a] > 0 !== d[b] > 0) cut.push(p.lerpVectors(v[a], v[b], d[a] / (d[a] - d[b])).clone());
        }
        if (cut.length !== 2) continue;
        const len = cut[0].distanceTo(cut[1]);
        sum.addScaledVector(cut[0], len / 2).addScaledVector(cut[1], len / 2);
        weight += len;
      }
    }
    if (weight > 0) return sum.divideScalar(weight);
    if (!kept) return null;
    // Whole, behind the cut: label it only if nothing solid lies between it and the cut surface.
    const towardsCut = plane.normal.clone().negate();
    const ray = new THREE.Raycaster(centre, towardsCut, 0, plane.distanceToPoint(centre));
    const solid = [...this.nodes].filter(([k, o]) => k !== name && o.visible && o.opacity > 0.5).flatMap(([, o]) => o.meshes);
    return ray.intersectObjects(solid, false).length ? null : centre;
  }

  /** Put every label next to its point without overlaps; a label that had to move away gets a line to its point. */
  private layoutLabels() {
    if (!this.labels.length) return;
    const w = this.container.clientWidth, h = this.container.clientHeight;
    const p = new THREE.Vector3();
    const shown = this.labels.map((label) => {
      p.copy(label.anchor).project(this.camera);
      if (label.along && (this.repickLabels || Math.abs(p.x) > 1 || Math.abs(p.y) > 1)) {
        this.pickPointInView(label);
        p.copy(label.anchor).project(this.camera);
      }
      return { label, x: ((p.x + 1) / 2) * w, y: ((1 - p.y) / 2) * h, on: Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && Math.abs(p.z) < 1 };
    });
    this.repickLabels = false;
    const on = shown.filter((s) => s.on);
    const placed = placeLabels(
      on.map((s) => ({ x: s.x, y: s.y, w: s.label.w, h: s.label.h, previous: s.label.slot })),
      { left: 4, top: 4, right: w - 4, bottom: h - VIEW_BAR_HEIGHT }, { centred: true, lineFrom: 0, clear: 10 },
    );
    for (const s of shown) if (!s.on) this.showLabel(s.label, false, false);
    on.forEach(({ label, x, y }, i) => {
      const at = placed[i];
      this.showLabel(label, !!at, !!at?.line);
      if (!at) return;
      label.slot = at.slot;
      label.el.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)`;
      if (!at.line) return;
      for (const [k, value] of Object.entries(at.line)) label.line.setAttribute(k, value.toFixed(1));
      label.dot.setAttribute("cx", x.toFixed(1));
      label.dot.setAttribute("cy", y.toFixed(1));
    });
  }

  private showLabel(l: ViewLabel, label: boolean, line: boolean) {
    l.el.style.visibility = label ? "" : "hidden";
    l.line.style.display = l.dot.style.display = line ? "" : "none";
  }

  screenshot(): string { this.renderer.render(this.scene, this.camera); return this.renderer.domElement.toDataURL("image/png"); }
}

/**
 * A bone's cut surface. Muscle attachments are sunk into the bones in the source atlas, so with the back-face fill
 * alone they show through a cut bone as patches. Here the bone's back and front faces are counted in the stencil
 * buffer, and a flat face on the cutting plane is drawn only where the count says the plane is inside the bone.
 */
interface BoneCut { count: THREE.Mesh[]; face: THREE.Mesh; box: THREE.Box3 }

const BONE_MATERIAL = "RL_Bone";

function addBoneCut(m: THREE.Mesh, colour: THREE.Color, order: number): BoneCut {
  const count = ([[THREE.BackSide, THREE.IncrementWrapStencilOp], [THREE.FrontSide, THREE.DecrementWrapStencilOp]] as const).map(([side, op]) => {
    const o = new THREE.Mesh(m.geometry, new THREE.MeshBasicMaterial({
      side, colorWrite: false, depthWrite: false, stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc,
      stencilFail: op, stencilZFail: op, stencilZPass: op,
    }));
    o.renderOrder = order;
    o.visible = false;
    o.raycast = () => {};
    m.add(o);
    return o;
  });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
    color: colour.clone().multiplyScalar(0.72), side: THREE.DoubleSide, stencilWrite: true, stencilRef: 0,
    stencilFunc: THREE.NotEqualStencilFunc, stencilFail: THREE.ZeroStencilOp, stencilZFail: THREE.ZeroStencilOp, stencilZPass: THREE.ZeroStencilOp,
  }));
  face.renderOrder = order + 0.5;
  face.visible = false;
  face.onAfterRender = (renderer) => renderer.clearStencil();
  return { count, face, box: new THREE.Box3().setFromObject(m) };
}

/** Hosts that cannot serve .glb receive the binary as {"glb_base64": "..."} JSON (see scripts/package-static.mjs). */
async function fetchBase64Model(url: string, onProgress?: (f: number) => void): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const total = Number(res.headers.get("content-length")) || 0;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    if (onProgress && total) onProgress(Math.min(1, got / total));
  }
  const text = new TextDecoder().decode(await new Blob(chunks as BlobPart[]).arrayBuffer());
  const bin = atob((JSON.parse(text) as { glb_base64: string }).glb_base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}
