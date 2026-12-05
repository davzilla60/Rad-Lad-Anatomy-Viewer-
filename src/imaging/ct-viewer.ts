// Reusable CT/MRI slice viewer on Cornerstone3D (spec 5.2). One orthographic viewport showing a NIfTI volume
// with an optional labelmap overlay. Knows nothing about anatomy: the caller maps label values to concepts.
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
  Enums as ToolEnums,
  PanTool,
  StackScrollTool,
  ToolGroupManager,
  WindowLevelTool,
  ZoomTool,
  addTool,
  init as toolsInit,
  segmentation,
} from "@cornerstonejs/tools";
import { cornerstoneNiftiImageLoader, createNiftiImageIdsAndCacheMetadata } from "@cornerstonejs/nifti-volume-loader";

export type Plane = "axial" | "coronal" | "sagittal";

const AXIS: Record<Plane, Enums.OrientationAxis> = {
  axial: Enums.OrientationAxis.AXIAL,
  coronal: Enums.OrientationAxis.CORONAL,
  sagittal: Enums.OrientationAxis.SAGITTAL,
};

let initialised: Promise<void> | null = null;
function initOnce(): Promise<void> {
  initialised ??= (async () => {
    await csInit();
    toolsInit();
    imageLoader.registerImageLoader("nifti", cornerstoneNiftiImageLoader as never);
    for (const t of [WindowLevelTool, PanTool, ZoomTool, StackScrollTool]) addTool(t);
  })();
  return initialised;
}

export interface CtViewerOptions {
  id: string;          // unique, used for engine/viewport/volume ids
  ctUrl: string;       // absolute or page-relative URL of a .nii / .nii.gz volume
  labelsUrl?: string;  // optional labelmap on the same grid (uint8, 0 = background)
  colours?: Record<number, [number, number, number]>;
  segmentNames?: Record<number, string>; // label value -> display name; every value used must appear here or in colours
  plane?: Plane;
}

export class CtViewer {
  private engine!: RenderingEngine;
  private viewportId: string;
  private ctVolumeId: string;
  private labelVolumeId: string | null = null;
  private segId: string;
  private toolGroupId: string;
  private plane: Plane;
  private listeners: (() => void)[] = [];
  private overlay = { visible: true, fill: 0.45, outline: true };

  private constructor(private element: HTMLDivElement, private opts: CtViewerOptions) {
    this.viewportId = `${opts.id}-vp`;
    this.ctVolumeId = `nifti-volume:${opts.id}-ct`;
    this.segId = `${opts.id}-labels`;
    this.toolGroupId = `${opts.id}-tools`;
    this.plane = opts.plane ?? "axial";
  }

  static async create(element: HTMLDivElement, opts: CtViewerOptions, onStatus?: (s: string) => void): Promise<CtViewer> {
    await initOnce();
    const v = new CtViewer(element, opts);
    await v.load(onStatus);
    return v;
  }

  private async load(onStatus?: (s: string) => void) {
    const abs = (u: string) => new URL(u, location.href).href; // the NIfTI loader requires absolute URLs
    onStatus?.("Loading CT…");
    const ctIds = await createNiftiImageIdsAndCacheMetadata({ url: abs(this.opts.ctUrl) });
    const ct = await volumeLoader.createAndCacheVolume(this.ctVolumeId, { imageIds: ctIds });

    this.engine = new RenderingEngine(`${this.opts.id}-engine`);
    this.element.oncontextmenu = (e) => e.preventDefault();
    this.engine.enableElement({
      viewportId: this.viewportId,
      type: Enums.ViewportType.ORTHOGRAPHIC,
      element: this.element,
      defaultOptions: { orientation: AXIS[this.plane], background: [0, 0, 0] as Types.Point3 },
    });
    ct.load?.();
    await setVolumesForViewports(this.engine, [{ volumeId: this.ctVolumeId }], [this.viewportId]);

    const tg = ToolGroupManager.createToolGroup(this.toolGroupId)!;
    for (const t of [WindowLevelTool, PanTool, ZoomTool, StackScrollTool]) tg.addTool(t.toolName);
    tg.addViewport(this.viewportId, this.engine.id);
    tg.setToolActive(WindowLevelTool.toolName, { bindings: [{ mouseButton: ToolEnums.MouseBindings.Primary }] });
    tg.setToolActive(PanTool.toolName, { bindings: [{ mouseButton: ToolEnums.MouseBindings.Auxiliary }] });
    tg.setToolActive(ZoomTool.toolName, { bindings: [{ mouseButton: ToolEnums.MouseBindings.Secondary }] });
    tg.setToolActive(StackScrollTool.toolName, { bindings: [{ mouseButton: ToolEnums.MouseBindings.Wheel }] });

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
      await segmentation.addLabelmapRepresentationToViewport(this.viewportId, [{ segmentationId: this.segId }]);
      for (const [k, c] of Object.entries(this.opts.colours ?? {})) {
        segmentation.config.color.setSegmentIndexColor(this.viewportId, this.segId, Number(k), [...c, 255] as Types.Color);
      }
      this.applyOverlayStyle();
    }

    const fire = () => this.listeners.forEach((f) => f());
    for (const ev of [Enums.Events.CAMERA_MODIFIED, Enums.Events.VOI_MODIFIED, Enums.Events.VOLUME_NEW_IMAGE]) {
      this.element.addEventListener(ev, fire);
    }
    eventTarget.addEventListener(Enums.Events.IMAGE_VOLUME_MODIFIED, fire);
    this.resizeObserver = new ResizeObserver(() => this.engine.resize(true, true));
    this.resizeObserver.observe(this.element);
    this.render();
  }
  private resizeObserver?: ResizeObserver;

  private get viewport(): Types.IVolumeViewport {
    return this.engine.getViewport(this.viewportId) as Types.IVolumeViewport;
  }

  onChange(f: () => void) { this.listeners.push(f); }
  render() { this.viewport.render(); }

  getPlane(): Plane { return this.plane; }
  setPlane(p: Plane) {
    if (p === this.plane) return;
    this.plane = p;
    this.viewport.setOrientation(AXIS[p]);
    this.viewport.resetCamera();
    this.render();
  }

  sliceCount(): number { return this.viewport.getNumberOfSlices(); }
  sliceIndex(): number { return this.viewport.getSliceIndex(); }
  async setSlice(index: number) {
    const n = this.sliceCount();
    await utilities.jumpToSlice(this.element, { imageIndex: Math.max(0, Math.min(n - 1, Math.round(index))) });
  }

  /** Window/level in Hounsfield units. */
  setWindow(width: number, centre: number) {
    this.viewport.setProperties({ voiRange: { lower: centre - width / 2, upper: centre + width / 2 } }, this.ctVolumeId);
    this.render();
  }
  getWindow(): { width: number; centre: number } {
    const r = this.viewport.getProperties(this.ctVolumeId).voiRange;
    return r ? { width: r.upper - r.lower, centre: (r.upper + r.lower) / 2 } : { width: 0, centre: 0 };
  }

  resetView() { this.viewport.resetCamera(); this.render(); }

  setOverlay(o: Partial<{ visible: boolean; fill: number; outline: boolean }>) {
    Object.assign(this.overlay, o);
    if (!this.labelVolumeId) return;
    segmentation.config.visibility.setSegmentationRepresentationVisibility(this.viewportId, { segmentationId: this.segId }, this.overlay.visible);
    this.applyOverlayStyle();
  }
  private applyOverlayStyle() {
    segmentation.config.style.setStyle(
      { viewportId: this.viewportId, segmentationId: this.segId, type: ToolEnums.SegmentationRepresentations.Labelmap },
      { renderFill: this.overlay.fill > 0, fillAlpha: this.overlay.fill, renderOutline: this.overlay.outline, outlineWidth: 2, outlineOpacity: 1 },
    );
    this.render();
  }
  setLabelVisible(value: number, visible: boolean) {
    if (!this.labelVolumeId) return;
    segmentation.config.visibility.setSegmentIndexVisibility(this.viewportId, { segmentationId: this.segId }, value, visible);
    this.render();
  }

  /** Label value and CT number under a canvas position (CSS pixels relative to the element). */
  sample(x: number, y: number): { label: number; hu: number | null; ijk: Types.Point3 } | null {
    const world = this.viewport.canvasToWorld([x, y] as Types.Point2);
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

  /** Move to the slice through the centre of a label (for "show me this structure"). */
  async jumpToLabel(value: number): Promise<boolean> {
    const lab = this.labelVolumeId ? cache.getVolume(this.labelVolumeId) : null;
    if (!lab) return false;
    this.centroids ??= this.computeCentroids(lab);
    const c = this.centroids.get(value);
    if (!c) return false;
    const world = utilities.transformIndexToWorld(lab.imageData, c);
    const cam = this.viewport.getCamera();
    const normal = cam.viewPlaneNormal!;
    const focal = cam.focalPoint!;
    // Move the camera along the view normal so the plane passes through the centroid; keep in-plane position.
    const d = (world[0] - focal[0]) * normal[0] + (world[1] - focal[1]) * normal[1] + (world[2] - focal[2]) * normal[2];
    const shift = normal.map((c) => c * d) as Types.Point3;
    this.viewport.setCamera({
      focalPoint: focal.map((c, i) => c + shift[i]) as Types.Point3,
      position: cam.position!.map((c, i) => c + shift[i]) as Types.Point3,
    });
    await this.setSlice(this.sliceIndex()); // snap onto a real slice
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
  orientationLabels(): { left: string; right: string; top: string; bottom: string } {
    const cam = this.viewport.getCamera();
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
    ToolGroupManager.destroyToolGroup(this.toolGroupId);
    segmentation.removeSegmentation?.(this.segId);
    this.engine?.destroy();
    cache.removeVolumeLoadObject(this.ctVolumeId);
    if (this.labelVolumeId) cache.removeVolumeLoadObject(this.labelVolumeId);
  }
}
