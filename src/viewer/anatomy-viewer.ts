// Reusable Three.js viewer: one engine for the full-body hub and every regional/systemic view.
// It knows nothing about anatomy: callers address meshes by glTF node name.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { turnOutwards } from "./winding";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { CSS2DObject, CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";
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
  opacity: number;
  visible: boolean;
}

export interface ClipSpec { plane: PlaneName; position: number; flip: boolean; tilt: number }

export class AnatomyViewer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  private labelRenderer: CSS2DRenderer;
  private model: THREE.Group | null = null;
  private nodes = new Map<string, NodeEntry>();
  private labels: CSS2DObject[] = [];
  private highlight = new Set<string>();
  private hover = new Set<string>();
  private clipPlane: THREE.Plane | null = null;
  private sectionFill = true;
  private needsRender = true;
  private raf = 0;
  private resizeObs: ResizeObserver;
  private bounds = new THREE.Box3();
  highlightColour = new THREE.Color("#72da7a");
  hoverColour = new THREE.Color("#b8f0bc");

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.localClippingEnabled = true;
    this.renderer.domElement.setAttribute("aria-hidden", "true");
    container.appendChild(this.renderer.domElement);

    this.labelRenderer = new CSS2DRenderer();
    this.labelRenderer.domElement.className = "label-layer";
    container.appendChild(this.labelRenderer.domElement);

    this.camera = new THREE.PerspectiveCamera(35, 1, 0.001, 50);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.screenSpacePanning = true;
    this.controls.addEventListener("change", () => this.invalidate());

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a80, 1.4));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(0.4, 0.6, 1);
    this.camera.add(key);
    this.scene.add(this.camera);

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
      this.labelRenderer.render(this.scene, this.camera);
    }
  };

  private resize() {
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    this.renderer.setSize(w, h);
    this.labelRenderer.setSize(w, h);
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
    this.labelRenderer.domElement.remove();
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
    for (const child of [...this.model.children]) {
      // GLTFLoader sanitises node names; the exact source name is kept in glTF extras.
      const key = (child.userData.source_object as string | undefined) ?? child.name;
      const meshes: THREE.Mesh[] = [];
      child.traverse((o) => { if (o instanceof THREE.Mesh) meshes.push(o); });
      turnOutwards(meshes.map((m) => m.geometry));
      const baseColours: THREE.Color[][] = [];
      const caps: THREE.Mesh[] = [];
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
      }
      this.nodes.set(key, { root: child, meshes, baseColours, caps, opacity: 1, visible: true });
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
    this.invalidate();
  }

  isVisible(name: string) { return this.nodes.get(name)?.visible ?? false; }

  setOpacity(name: string, opacity: number) {
    const n = this.nodes.get(name);
    if (!n) return;
    n.opacity = opacity;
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
      this.invalidate();
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  setView(view: ViewName) {
    const dist = this.camera.position.distanceTo(this.controls.target);
    this.camera.position.copy(this.controls.target).addScaledVector(VIEW_DIRECTIONS[view].clone().normalize(), dist);
    this.controls.update();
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
    }
    this.invalidate();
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

  setLabels(items: { node: string; text: string; onClick?: () => void }[]) {
    for (const l of this.labels) { l.removeFromParent(); l.element.remove(); }
    this.labels = [];
    for (const it of items) {
      const n = this.nodes.get(it.node);
      if (!n || !n.visible) continue;
      const el = document.createElement("button");
      el.type = "button";
      el.className = "anat-label";
      el.textContent = it.text;
      if (it.onClick) el.addEventListener("click", (e) => { e.stopPropagation(); it.onClick!(); });
      const obj = new CSS2DObject(el);
      const box = this.boxOf([it.node]);
      obj.position.copy(box.getCenter(new THREE.Vector3()));
      this.scene.add(obj);
      this.labels.push(obj);
    }
    this.invalidate();
  }

  screenshot(): string { this.renderer.render(this.scene, this.camera); return this.renderer.domElement.toDataURL("image/png"); }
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
