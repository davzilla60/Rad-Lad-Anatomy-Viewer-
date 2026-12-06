// Reusable CT/MRI slice viewer on Cornerstone3D (spec 5.2). Three orthographic viewports (axial, coronal,
// sagittal) on one NIfTI volume, with an optional labelmap overlay. In the three-plane layout a crosshair links
// them: clicking or dragging in one plane moves the other two to the same point. In the single layout only the
// active plane is shown. Knows nothing about anatomy: the caller maps label values to concepts.
//
// Coordinates: the NIfTI loader converts RAS (NIfTI) to LPS (DICOM/Cornerstone patient space).
// Screen orientation follows the radiological convention Cornerstone uses: on axial and coronal images the
// patient's right is on the viewer's left. orientationLabels() derives the edge letters from the camera, so they
// stay correct whatever the plane.
import {
  Enums,
  RenderingEngine,
  cache,
  eventTarget,
  imageLoader,
  init as csInit,
  setVolumesForViewports,
  utilities,
  volumeLoader,
  type Types,
} from "@cornerstonejs/core";
import {
  CrosshairsTool,
  Enums as ToolEnums,
  PanTool,
  StackScrollTool,
  ToolGroupManager,
  WindowLevelTool,
  ZoomTool,
  addTool,
  init as toolsInit,
  segmentation,
  synchronizers,
  SynchronizerManager,
} from "@cornerstonejs/tools";
import { cornerstoneNiftiImageLoader, createNiftiImageIdsAndCacheMetadata } from "@cornerstonejs/nifti-volume-loader";

export type Plane = "axial" | "coronal" | "sagittal";
export type Layout = "single" | "three";
export type PrimaryTool = "crosshairs" | "window";
export const PLANES: Plane[] = ["axial", "coronal", "sagittal"];

const AXIS: Record<Plane, Enums.OrientationAxis> = {
  axial: Enums.OrientationAxis.AXIAL,
  coronal: Enums.OrientationAxis.CORONAL,
  sagittal: Enums.OrientationAxis.SAGITTAL,
};
/** Crosshair line colour per plane: a plane's line in the other views has that plane's colour. */
export const PLANE_COLOURS: Record<Plane, string> = { axial: "rgb(255, 216, 77)", coronal: "rgb(114, 218, 122)", sagittal: "rgb(95, 180, 255)" };

/**
 * Cornerstone's crosshair with two changes:
 * - It resets all three views whenever any one camera is reset, and every canvas resize resets each camera briefly
 *   before restoring it. Together that undid "go to structure" and any window resize. Here a camera reset is
 *   ignored: the crosshair already follows every camera change, and "reset view" resets all three.
 * - Its click-to-jump only works when the lines may also be rotated into oblique planes. Rotation stays off (the
 *   planes stay axial/coronal/sagittal for teaching), so a click moves the crosshair centre directly instead. That
 *   only slides each plane along its own axis; nothing pans.
 */
class LinkedCrosshairsTool extends CrosshairsTool {
  static toolName = "RadLadCrosshairs";
  constructor(toolProps = {}) {
    super(toolProps);
    this.onResetCamera = () => {};
    this._jump = (_enabledElement: unknown, jumpWorld: Types.Point3) => { this.setToolCenter(jumpWorld); return true; };
  }
}

const TOOLS = [WindowLevelTool, PanTool, ZoomTool, StackScrollTool, LinkedCrosshairsTool];
let initialised: Promise<void> | null = null;
function initOnce(): Promise<void> {
  initialised ??= (async () => {
    await csInit();
    toolsInit();
    imageLoader.registerImageLoader("nifti", cornerstoneNiftiImageLoader as never);
    for (const t of TOOLS) addTool(t);
  })();
  return initialised;
}

export interface CtViewerOptions {
  id: string;          // unique, used for engine/viewport/volume ids
  ctUrl: string;       // absolute or page-relative URL of a .nii / .nii.gz volume
  labelsUrl?: string;  // optional labelmap on the same grid (uint8, 0 = background)
  colours?: Record<number, [number, number, number]>;
  segmentNames?: Record<number, string>; // label value -> display name; every value used must appear here or in colours
  elements: Record<Plane, HTMLDivElement>; // one element per plane; the caller lays them out (see setLayout)
  active?: Plane;
  layout?: Layout;
}

export class CtViewer {
  private engine!: RenderingEngine;
  private ctVolumeId: string;
  private labelVolumeId: string | null = null;
  private segId: string;
  private toolGroupId: string;
  private voiSyncId: string;
  private active: Plane;
  private layout: Layout;
  private primary: PrimaryTool = "crosshairs";
  private listeners: (() => void)[] = [];
  private overlay = { visible: true, fill: 0.45, outline: true };
  private resizeObserver?: ResizeObserver;

  private constructor(private opts: CtViewerOptions) {
    this.ctVolumeId = `nifti-volume:${opts.id}-ct`;
    this.segId = `${opts.id}-labels`;
    this.toolGroupId = `${opts.id}-tools`;
    this.voiSyncId = `${opts.id}-voi`;
    this.active = opts.active ?? "axial";
    this.layout = opts.layout ?? "three";
  }

  static async create(opts: CtViewerOptions, onStatus?: (s: string) => void): Promise<CtViewer> {
    await initOnce();
    const v = new CtViewer(opts);
    await v.load(onStatus);
    return v;
  }

  private vpId(p: Plane) { return `${this.opts.id}-${p}`; }
  private el(p: Plane) { return this.opts.elements[p]; }
  private vp(p: Plane = this.active): Types.IVolumeViewport {
    return this.engine.getViewport(this.vpId(p)) as Types.IVolumeViewport;
  }
  private get vpIds() { return PLANES.map((p) => this.vpId(p)); }

  private async load(onStatus?: (s: string) => void) {
    const abs = (u: string) => new URL(u, location.href).href; // the NIfTI loader requires absolute URLs
    onStatus?.("Loading CT…");
    const ctIds = await createNiftiImageIdsAndCacheMetadata({ url: abs(this.opts.ctUrl) });
    const ct = await volumeLoader.createAndCacheVolume(this.ctVolumeId, { imageIds: ctIds });

    this.engine = new RenderingEngine(`${this.opts.id}-engine`);
    this.engine.setViewports(PLANES.map((p) => {
      this.el(p).oncontextmenu = (e) => e.preventDefault();
      return {
        viewportId: this.vpId(p),
        type: Enums.ViewportType.ORTHOGRAPHIC,
        element: this.el(p),
        defaultOptions: { orientation: AXIS[p], background: [0, 0, 0] as Types.Point3 },
      };
    }));
    ct.load?.();
    await setVolumesForViewports(this.engine, [{ volumeId: this.ctVolumeId }], this.vpIds);

    const tg = ToolGroupManager.createToolGroup(this.toolGroupId)!;
    for (const t of [WindowLevelTool, PanTool, ZoomTool, StackScrollTool]) tg.addTool(t.toolName);
    // Crosshairs: move only (no rotation into oblique planes, no slab thickness): keeps the views orthogonal.
    tg.addTool(LinkedCrosshairsTool.toolName, {
      getReferenceLineColor: (vpId: string) => PLANE_COLOURS[PLANES.find((p) => this.vpId(p) === vpId) ?? "axial"],
      getReferenceLineControllable: () => true,
      getReferenceLineDraggableRotatable: () => false,
      getReferenceLineSlabThicknessControlsOn: () => false,
      mobile: { enabled: false, opacity: 0.8, handleRadius: 9 },
    });
    for (const id of this.vpIds) tg.addViewport(id, this.engine.id);
    tg.setToolActive(PanTool.toolName, { bindings: [{ mouseButton: ToolEnums.MouseBindings.Auxiliary }] });
    tg.setToolActive(ZoomTool.toolName, { bindings: [{ mouseButton: ToolEnums.MouseBindings.Secondary }] });
    tg.setToolActive(StackScrollTool.toolName, { bindings: [{ mouseButton: ToolEnums.MouseBindings.Wheel }] });

    // Window/level dragged in one plane applies to all three.
    const voi = synchronizers.createVOISynchronizer(this.voiSyncId, { syncInvertState: false, syncColormap: false } as never);
    for (const id of this.vpIds) voi.add({ renderingEngineId: this.engine.id, viewportId: id });

    if (this.opts.labelsUrl) {
      onStatus?.("Loading labels…");
      // Load the exported label volume, then copy it into a labelmap derived from the CT. Cornerstone renders
      // segmentations from derived labelmaps; a plainly loaded volume gets an actor but no voxel data on the GPU.
      const srcId = `nifti-volume:${this.opts.id}-labels-src`;
      const labIds = await createNiftiImageIdsAndCacheMetadata({ url: abs(this.opts.labelsUrl) });
      const src = await volumeLoader.createAndCacheVolume(srcId, { imageIds: labIds });
      await new Promise<void>((resolve) => (src.load ? src.load(() => resolve()) : resolve()));
      await new Promise<void>((resolve) => (ct.load ? ct.load(() => resolve()) : resolve()));
      if (src.dimensions.join() !== ct.dimensions.join()) throw new Error("Label volume grid differs from the CT");
      this.labelVolumeId = `${this.opts.id}-labelmap`;
      const lab = volumeLoader.createAndCacheDerivedLabelmapVolume(this.ctVolumeId, { volumeId: this.labelVolumeId });
      lab.voxelManager.setCompleteScalarDataArray!(src.voxelManager.getCompleteScalarDataArray() as ArrayLike<number>);
      cache.removeVolumeLoadObject(srcId);
      // Every label value must be registered as a segment: Cornerstone silently ignores visibility (and other
      // per-segment) changes for segment indices it does not know about, and by default it only knows segment 1.
      const values = new Set([...Object.keys(this.opts.colours ?? {}), ...Object.keys(this.opts.segmentNames ?? {})].map(Number));
      const segments = Object.fromEntries([...values].map((v) => [v, { label: this.opts.segmentNames?.[v] ?? `Label ${v}` }]));
      segmentation.addSegmentations([{
        segmentationId: this.segId,
        representation: { type: ToolEnums.SegmentationRepresentations.Labelmap, data: { volumeId: this.labelVolumeId } },
        config: { segments },
      }]);
      for (const id of this.vpIds) {
        await segmentation.addLabelmapRepresentationToViewport(id, [{ segmentationId: this.segId }]);
        for (const [k, c] of Object.entries(this.opts.colours ?? {})) {
          segmentation.config.color.setSegmentIndexColor(id, this.segId, Number(k), [...c, 255] as Types.Color);
        }
      }
      this.applyOverlayStyle();
    }

    const fire = () => this.listeners.forEach((f) => f());
    for (const p of PLANES) {
      for (const ev of [Enums.Events.CAMERA_MODIFIED, Enums.Events.VOI_MODIFIED, Enums.Events.VOLUME_NEW_IMAGE]) {
        this.el(p).addEventListener(ev, fire);
      }
      // The plane the user last pressed in becomes the active one (slider, keys and URL follow it).
      this.el(p).addEventListener("pointerdown", () => this.setActive(p), { capture: true });
      this.el(p).addEventListener("wheel", () => this.setActive(p), { capture: true, passive: true });
    }
    eventTarget.addEventListener(Enums.Events.IMAGE_VOLUME_MODIFIED, fire);
    this.resizeObserver = new ResizeObserver(() => this.engine.resize(true, true));
    for (const p of PLANES) this.resizeObserver.observe(this.el(p));
    this.applyTools();
    this.render();
  }

  onChange(f: () => void) { this.listeners.push(f); }
  private fire() { this.listeners.forEach((f) => f()); }
  render() { this.engine.renderViewports(this.vpIds); }

  getActive(): Plane { return this.active; }
  setActive(p: Plane) {
    if (p === this.active) return;
    this.active = p;
    this.fire();
  }
  getLayout(): Layout { return this.layout; }
  /** The caller shows/hides the elements; this switches the crosshair on or off to match. */
  setLayout(l: Layout) {
    if (l === this.layout) return;
    this.layout = l;
    this.applyTools();
    requestAnimationFrame(() => { this.engine.resize(true, true); this.render(); this.fire(); });
  }
  getPrimaryTool(): PrimaryTool { return this.primary; }
  /** What the left mouse button does in the three-plane layout. In the single layout it is always window/level. */
  setPrimaryTool(t: PrimaryTool) { this.primary = t; this.applyTools(); this.fire(); }

  private applyTools() {
    const tg = ToolGroupManager.getToolGroup(this.toolGroupId);
    if (!tg) return;
    const primary = [{ mouseButton: ToolEnums.MouseBindings.Primary }];
    const crosshairs = this.layout === "three" && this.primary === "crosshairs";
    if (crosshairs) {
      tg.setToolPassive(WindowLevelTool.toolName);
      tg.setToolActive(LinkedCrosshairsTool.toolName, { bindings: primary });
    } else {
      // Keep the crosshair lines visible (enabled) in the three-plane layout while the left button does window/level.
      if (this.layout === "three") tg.setToolEnabled(LinkedCrosshairsTool.toolName);
      else tg.setToolDisabled(LinkedCrosshairsTool.toolName);
      tg.setToolActive(WindowLevelTool.toolName, { bindings: primary });
    }
    this.render();
  }

  sliceCount(p: Plane = this.active): number { return this.vp(p).getNumberOfSlices(); }
  sliceIndex(p: Plane = this.active): number { return this.vp(p).getSliceIndex(); }
  async setSlice(index: number, p: Plane = this.active) {
    const n = this.sliceCount(p);
    await utilities.jumpToSlice(this.el(p), { imageIndex: Math.max(0, Math.min(n - 1, Math.round(index))) });
  }

  /** Window/level in Hounsfield units, applied to all planes. */
  setWindow(width: number, centre: number) {
    for (const p of PLANES) this.vp(p).setProperties({ voiRange: { lower: centre - width / 2, upper: centre + width / 2 } }, this.ctVolumeId);
    this.render();
  }
  getWindow(): { width: number; centre: number } {
    const r = this.vp().getProperties(this.ctVolumeId).voiRange;
    return r ? { width: r.upper - r.lower, centre: (r.upper + r.lower) / 2 } : { width: 0, centre: 0 };
  }

  resetView() {
    for (const p of PLANES) this.vp(p).resetCamera();
    this.render();
  }

  setOverlay(o: Partial<{ visible: boolean; fill: number; outline: boolean }>) {
    Object.assign(this.overlay, o);
    if (!this.labelVolumeId) return;
    for (const id of this.vpIds) {
      segmentation.config.visibility.setSegmentationRepresentationVisibility(id, { segmentationId: this.segId }, this.overlay.visible);
    }
    this.applyOverlayStyle();
  }
  private applyOverlayStyle() {
    for (const id of this.vpIds) {
      segmentation.config.style.setStyle(
        { viewportId: id, segmentationId: this.segId, type: ToolEnums.SegmentationRepresentations.Labelmap },
        { renderFill: this.overlay.fill > 0, fillAlpha: this.overlay.fill, renderOutline: this.overlay.outline, outlineWidth: 2, outlineOpacity: 1 },
      );
    }
    this.render();
  }
  setLabelVisible(value: number, visible: boolean) {
    if (!this.labelVolumeId) return;
    for (const id of this.vpIds) {
      segmentation.config.visibility.setSegmentIndexVisibility(id, { segmentationId: this.segId }, value, visible);
    }
    this.render();
  }

  /** Label value and CT number under a canvas position (CSS pixels relative to that plane's element). */
  sample(p: Plane, x: number, y: number): { label: number; hu: number | null; ijk: Types.Point3 } | null {
    const world = this.vp(p).canvasToWorld([x, y] as Types.Point2);
    const ct = cache.getVolume(this.ctVolumeId);
    if (!ct) return null;
    const ijk = utilities.transformWorldToIndex(ct.imageData, world) as Types.Point3;
    const dims = ct.dimensions;
    if (ijk.some((v, i) => v < 0 || v >= dims[i])) return null;
    const hu = Number(ct.voxelManager.getAtIJK(ijk[0], ijk[1], ijk[2]));
    const lab = this.labelVolumeId ? cache.getVolume(this.labelVolumeId) : null;
    const label = lab ? Number(lab.voxelManager.getAtIJK(ijk[0], ijk[1], ijk[2])) || 0 : 0;
    return { label, hu: Number.isFinite(hu) ? hu : null, ijk };
  }

  /** Move every plane through the centre of a label (for "show me this structure"); the crosshair follows. */
  async jumpToLabel(value: number): Promise<boolean> {
    const lab = this.labelVolumeId ? cache.getVolume(this.labelVolumeId) : null;
    if (!lab) return false;
    this.centroids ??= this.computeCentroids(lab);
    const c = this.centroids.get(value);
    if (!c) return false;
    const world = utilities.transformIndexToWorld(lab.imageData, c);
    for (const p of PLANES) {
      const vp = this.vp(p);
      const cam = vp.getCamera();
      const normal = cam.viewPlaneNormal!;
      const focal = cam.focalPoint!;
      // Shift the camera along the view normal so the plane passes through the centroid. The in-plane position is
      // kept (no panning), so the image does not jump sideways; the crosshair marks the point instead.
      const d = (world[0] - focal[0]) * normal[0] + (world[1] - focal[1]) * normal[1] + (world[2] - focal[2]) * normal[2];
      const shift = normal.map((n) => n * d) as Types.Point3;
      vp.setCamera({
        focalPoint: focal.map((f, i) => f + shift[i]) as Types.Point3,
        position: cam.position!.map((q, i) => q + shift[i]) as Types.Point3,
      });
      await this.setSlice(this.sliceIndex(p), p); // snap onto a real slice
    }
    this.render();
    return true;
  }

  private centroids?: Map<number, Types.Point3>;
  /** One pass over the label array: voxel-index centroid of every label value. */
  private computeCentroids(lab: Types.IImageVolume): Map<number, Types.Point3> {
    const [nx, ny] = lab.dimensions;
    const data = lab.voxelManager.getCompleteScalarDataArray() as ArrayLike<number>;
    const acc = new Map<number, [number, number, number, number]>();
    for (let idx = 0; idx < data.length; idx++) {
      const v = data[idx];
      if (!v) continue;
      const i = idx % nx, j = Math.floor(idx / nx) % ny, k = Math.floor(idx / (nx * ny));
      const a = acc.get(v) ?? [0, 0, 0, 0];
      a[0] += i; a[1] += j; a[2] += k; a[3]++;
      acc.set(v, a);
    }
    return new Map([...acc].map(([v, a]) => [v, [a[0] / a[3], a[1] / a[3], a[2] / a[3]] as Types.Point3]));
  }

  /** Patient-direction letters for the left, right, top and bottom screen edges (LPS: +x L, +y P, +z S). */
  orientationLabels(p: Plane = this.active): { left: string; right: string; top: string; bottom: string } {
    const cam = this.vp(p).getCamera();
    const up = cam.viewUp!, n = cam.viewPlaneNormal!;
    // screen-right = viewUp x viewPlaneNormal (viewPlaneNormal points from the focal point towards the camera)
    const right: Types.Point3 = [up[1] * n[2] - up[2] * n[1], up[2] * n[0] - up[0] * n[2], up[0] * n[1] - up[1] * n[0]];
    const name = (v: number[]) => {
      const letters: [string, string][] = [["L", "R"], ["P", "A"], ["S", "I"]];
      return v.map((c, i) => ({ c, i })).filter(({ c }) => Math.abs(c) > 0.3)
        .sort((a, b) => Math.abs(b.c) - Math.abs(a.c))
        .map(({ c, i }) => (c > 0 ? letters[i][0] : letters[i][1])).join("");
    };
    const neg = (v: number[]) => v.map((c) => -c);
    return { right: name(right), left: name(neg(right)), top: name(up), bottom: name(neg(up)) };
  }

  destroy() {
    this.resizeObserver?.disconnect();
    SynchronizerManager.destroySynchronizer(this.voiSyncId);
    ToolGroupManager.destroyToolGroup(this.toolGroupId);
    segmentation.removeSegmentation?.(this.segId);
    this.engine?.destroy();
    cache.removeVolumeLoadObject(this.ctVolumeId);
    if (this.labelVolumeId) cache.removeVolumeLoadObject(this.labelVolumeId);
  }
}
