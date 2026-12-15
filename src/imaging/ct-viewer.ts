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
  ArrowAnnotateTool,
  CrosshairsTool,
  PlanarFreehandROITool,
  ProbeTool,
  annotation as csAnnotation,
  drawing,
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

import { placeLabels } from "../ui/label-layout";

export type Plane = "axial" | "coronal" | "sagittal";
export type Layout = "single" | "three";
export type AnnotationTool = "landmark" | "arrow" | "outline";
export type PrimaryTool = "crosshairs" | "window" | AnnotationTool;

/** An annotation as the viewer sees it: geometry in patient space plus where it was drawn. No anatomy. */
export interface ViewerAnnotation {
  uid: string;
  kind: AnnotationTool;
  plane: Plane;
  slice: number;
  normal: Types.Point3;
  up: Types.Point3;
  points: Types.Point3[]; // patient space (LPS, mm)
  voxels: Types.Point3[]; // fractional voxel indices on the CT grid
  closed?: boolean;
  label?: string;
}
export type AnnotationEvent = { type: "completed" | "modified" | "removed" | "selected"; uid: string; annotation?: ViewerAnnotation };
export const PLANES: Plane[] = ["axial", "coronal", "sagittal"];

const AXIS: Record<Plane, Enums.OrientationAxis> = {
  axial: Enums.OrientationAxis.AXIAL,
  coronal: Enums.OrientationAxis.CORONAL,
  sagittal: Enums.OrientationAxis.SAGITTAL,
};
/** Cornerstone's standard camera for each plane (LPS), used to pick the nearest voxel axes on an oblique scan. */
const STANDARD: Record<Plane, { normal: Types.Point3; up: Types.Point3 }> = {
  axial: { normal: [0, 0, -1], up: [0, -1, 0] },
  coronal: { normal: [0, -1, 0], up: [0, 0, 1] },
  sagittal: { normal: [1, 0, 0], up: [0, 0, 1] },
};
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** The volume's voxel axes (row-major 3x3 direction cosines, LPS) as three vectors. */
const axesOf = (direction: ArrayLike<number>) => [0, 1, 2].map((i) => [direction[i * 3], direction[i * 3 + 1], direction[i * 3 + 2]] as Types.Point3);

/**
 * Cameras for the three planes lying exactly on the voxel grid, so an oblique scan (e.g. shoulder MRI tilted 20-45
 * degrees) is shown as acquired instead of cut across. Each plane gets its own voxel axis as normal: the assignment
 * that best matches the standard normals, with the acquired (thick-slice) axis kept for the acquisition plane when
 * it is known. Choosing per plane is not enough: at 45 degrees two planes can pick the same axis. Up is the nearer of
 * the plane's two in-plane axes to the standard up. The letters at the edges show the tilt.
 */
function gridOrientations(direction: ArrayLike<number>, spacing: ArrayLike<number>, acquisition?: Plane) {
  const axes = axesOf(direction);
  const thick = Math.max(...Array.from(spacing)) > 1.2 * Math.min(...Array.from(spacing)) ? Array.from(spacing).indexOf(Math.max(...Array.from(spacing))) : -1;
  const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]
    .filter((perm) => !acquisition || thick < 0 || perm[PLANES.indexOf(acquisition)] === thick);
  const score = (perm: number[]) => PLANES.reduce((t, p, i) => t + Math.abs(dot(axes[perm[i]], STANDARD[p].normal)), 0);
  const best = perms.reduce((b, perm) => (score(perm) > score(b) ? perm : b), perms[0]);
  const signed = (i: number, v: Types.Point3) => axes[i].map((c) => (dot(axes[i], v) < 0 ? -c : c)) as Types.Point3;
  return Object.fromEntries(PLANES.map((p, i) => {
    const n = best[i];
    const [u1, u2] = [0, 1, 2].filter((k) => k !== n);
    const u = Math.abs(dot(axes[u1], STANDARD[p].up)) >= Math.abs(dot(axes[u2], STANDARD[p].up)) ? u1 : u2;
    return [p, { viewPlaneNormal: signed(n, STANDARD[p].normal), viewUp: signed(u, STANDARD[p].up) }];
  })) as Record<Plane, { viewPlaneNormal: Types.Point3; viewUp: Types.Point3 }>;
}

type PlaneMeta = { imagePositionPatient: number[]; pixelSpacing: number[]; sliceThickness: number; rowPixelSpacing: number; columnPixelSpacing: number };
/**
 * Work around two geometry bugs in @cornerstonejs/nifti-volume-loader 5.28. Neither shows with cubic voxels (the CT).
 * - Slice positions. It places slice i at origin + i * (dx * spacing_i, dy * spacing_j, dz * spacing_k), with
 *   (dx, dy, dz) the slice direction, where every component should use the slice spacing (k). On the axial shoulder
 *   MRI (0.44 x 0.44 x 2.6 mm, tilted 23 degrees) slices came out 2.26 mm apart instead of 2.6, and positions drifted
 *   from the NIfTI affine by up to 9 mm.
 * - Pixel spacing order. It sets pixelSpacing to [spacing_i, spacing_j], but Cornerstone reads it as [between rows,
 *   between columns] = [spacing_j, spacing_i] (its rowPixelSpacing/columnPixelSpacing are right). With unequal in-plane
 *   spacing (the sagittal shoulder MRI: 3.6 x 0.5 mm) the image was squeezed to a sliver.
 * This rewrites each slice's metadata from the first slice: the slice direction recovered from the loader's own step,
 * the slice spacing, and the pixel spacing in Cornerstone's order.
 */
function fixNiftiSlicePositions(imageIds: string[]) {
  const gm = utilities.genericMetadataProvider;
  const get = (id: string) => gm.get("imagePlaneModule", id) as PlaneMeta | undefined;
  const a = get(imageIds[0]), b = imageIds.length > 1 ? get(imageIds[1]) : undefined;
  if (!a) return;
  const [si, sj] = a.pixelSpacing; // as the loader wrote it: [spacing_i, spacing_j]
  const step = [si, sj, a.sliceThickness];
  const dir = b ? [0, 1, 2].map((c) => (b.imagePositionPatient[c] - a.imagePositionPatient[c]) / step[c]) : [0, 0, 0];
  imageIds.forEach((id, i) => {
    const m = get(id)!;
    gm.add(id, { type: "imagePlaneModule", metadata: {
      ...m,
      pixelSpacing: [sj, si],
      imagePositionPatient: a.imagePositionPatient.map((o, c) => o + i * a.sliceThickness * dir[c]),
    } });
  });
}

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

/**
 * Cornerstone's probe, with the names placed by the shared label layout: next to their points, not overlapping, and
 * with a line when a name had to move away. (Cornerstone stacks overlapping names downwards with no line.)
 */
class NamedPointTool extends ProbeTool {
  static toolName = ProbeTool.toolName;
  constructor(toolProps = {}) {
    super(toolProps);
    const drawPoints = this.renderAnnotation;
    this.renderAnnotation = (enabledElement, svg) => {
      const drawn = drawPoints(enabledElement, svg);
      if (!drawn) return drawn;
      const { viewport } = enabledElement;
      const { element } = viewport;
      const all = csAnnotation.state.getAnnotations(this.getToolName(), element) ?? [];
      const shown = (this.filterInteractableAnnotationsForElement(element, all) ?? [])
        .filter((a) => csAnnotation.visibility.isAnnotationVisible(a.annotationUID!) && (a.data as { label?: string }).label)
        .map((a) => {
          const text = (a.data as { label: string }).label;
          const [x, y] = viewport.worldToCanvas(a.data.handles!.points![0]);
          return { a, text, x, y, w: textWidth(text), h: 18 };
        })
        .filter((s) => s.x >= 0 && s.y >= 0 && s.x <= element.clientWidth && s.y <= element.clientHeight);
      // Keep clear of the orientation letters at the edges.
      const bounds = { left: 20, top: 20, right: element.clientWidth - 20, bottom: element.clientHeight - 22 };
      placeLabels(shown, bounds, { clear: 9 }).forEach((at, i) => {
        if (!at) return;
        const { a, text, x, y } = shown[i];
        const uid = a.annotationUID!;
        const styleSpecifier = { toolGroupId: this.toolGroupId, toolName: this.getToolName(), viewportId: viewport.id, annotationUID: uid };
        const { color } = this.getAnnotationStyle({ annotation: a, styleSpecifier }) as { color: string };
        if (at.line) {
          const { x2, y2 } = at.line;
          const d = Math.hypot(x2 - x, y2 - y), from = 7 / d; // start at the edge of the point's circle
          drawing.drawLine(svg, uid, "name", [x + (x2 - x) * from, y + (y2 - y) * from], [x2, y2], { color, lineWidth: 1 });
        }
        drawing.drawTextBox(svg, uid, "name", [text], [at.x, at.y], { ...this.getLinkedTextBoxStyle(styleSpecifier, a), color, padding: 0, background: "rgba(0, 0, 0, 0.45)", textBoxBorderRadius: 3 });
      });
      return drawn;
    };
  }
}

let measure: CanvasRenderingContext2D | null = null;
/** Width of a name as Cornerstone draws it (14px Helvetica/Arial). */
function textWidth(text: string): number {
  measure ??= document.createElement("canvas").getContext("2d")!;
  measure.font = "14px Helvetica, Arial, sans-serif";
  return Math.ceil(measure.measureText(text).width) + 4;
}

// Landmark = Cornerstone's probe (a point), arrow = arrow annotate, outline = planar freehand ROI. Each shows only its
// label (the structure name), not intensity statistics.
const ANNOTATION_TOOLS: Record<AnnotationTool, string> = {
  landmark: ProbeTool.toolName,
  arrow: ArrowAnnotateTool.toolName,
  outline: PlanarFreehandROITool.toolName,
};
const KIND_BY_TOOL = Object.fromEntries(Object.entries(ANNOTATION_TOOLS).map(([k, v]) => [v, k as AnnotationTool]));
const MAX_OUTLINE_POINTS = 2000;

const TOOLS = [WindowLevelTool, PanTool, ZoomTool, StackScrollTool, LinkedCrosshairsTool, NamedPointTool, ArrowAnnotateTool, PlanarFreehandROITool];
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
  /** Lay each plane on the voxel grid (for oblique acquisitions such as shoulder MRI). Default: patient axes. */
  gridAligned?: boolean;
  /** The plane the series was acquired in; with gridAligned it keeps the thick-slice axis for this plane. */
  acquisitionPlane?: Plane;
  /**
   * Show only the acquisition plane (a 2D, thick-slice series cannot be honestly reconstructed in other planes):
   * the active plane stays on it and the layout stays single.
   */
  acquiredOnly?: boolean;
  /** Name of the image in status messages, e.g. "CT" or "MRI". */
  imageName?: string;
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
    onStatus?.(`Loading ${this.opts.imageName ?? "CT"}…`);
    const ctIds = await createNiftiImageIdsAndCacheMetadata({ url: abs(this.opts.ctUrl) });
    fixNiftiSlicePositions(ctIds);
    const ct = await volumeLoader.createAndCacheVolume(this.ctVolumeId, { imageIds: ctIds });

    this.engine = new RenderingEngine(`${this.opts.id}-engine`);
    const grid = this.opts.gridAligned ? gridOrientations(ct.direction, ct.spacing, this.opts.acquisitionPlane) : null;
    this.engine.setViewports(PLANES.map((p) => {
      this.el(p).oncontextmenu = (e) => e.preventDefault();
      return {
        viewportId: this.vpId(p),
        type: Enums.ViewportType.ORTHOGRAPHIC,
        element: this.el(p),
        defaultOptions: { orientation: grid ? grid[p] : AXIS[p], background: [0, 0, 0] as Types.Point3 },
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
    const labelLines = (data: { label?: string; text?: string }) => [data.label || data.text || ""].filter(Boolean);
    tg.addTool(NamedPointTool.toolName, { getTextLines: () => undefined }); // it draws its names itself
    tg.addTool(ArrowAnnotateTool.toolName, {
      getTextCallback: (done: (t: string) => void) => done(this.newLabel),
      changeTextCallback: (_d: unknown, _e: unknown, done: (t: string) => void) => done(this.newLabel), // double-click: relabel with the current structure
      arrowFirst: true,
    });
    tg.addTool(PlanarFreehandROITool.toolName, {
      calculateStats: false, getTextLines: labelLines, allowOpenContours: true,
      smoothing: { smoothOnAdd: true, smoothOnEdit: false, knotsRatioPercentageOnAdd: 30, knotsRatioPercentageOnEdit: 40 },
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
      fixNiftiSlicePositions(labIds);
      const src = await volumeLoader.createAndCacheVolume(srcId, { imageIds: labIds });
      await new Promise<void>((resolve) => (src.load ? src.load(() => resolve()) : resolve()));
      await new Promise<void>((resolve) => (ct.load ? ct.load(() => resolve()) : resolve()));
      if (src.dimensions.join() !== ct.dimensions.join()) throw new Error("Label volume grid differs from the image");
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
    this.bindAnnotationEvents();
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
    if (this.opts.acquiredOnly && this.opts.acquisitionPlane && p !== this.opts.acquisitionPlane) return;
    this.active = p;
    this.fire();
  }
  getLayout(): Layout { return this.layout; }
  /** The caller shows/hides the elements; this switches the crosshair on or off to match. */
  setLayout(l: Layout) {
    if (l === this.layout) return;
    if (this.opts.acquiredOnly && l === "three") return;
    this.layout = l;
    this.applyTools();
    requestAnimationFrame(() => { this.engine.resize(true, true); this.render(); this.fire(); });
  }
  getPrimaryTool(): PrimaryTool { return this.primary; }
  /** What the left mouse button does in the three-plane layout. In the single layout it is always window/level. */
  setPrimaryTool(t: PrimaryTool) {
    if (this.readOnly && t in ANNOTATION_TOOLS) return;
    this.primary = t; this.applyTools(); this.fire();
  }

  private readOnly = false;
  /** Learner view: annotations are drawn but cannot be created, moved or deleted. */
  setReadOnly(on: boolean) {
    this.readOnly = on;
    if (on && this.primary in ANNOTATION_TOOLS) this.primary = this.layout === "three" ? "crosshairs" : "window";
    this.applyTools();
    this.fire();
  }

  private applyTools() {
    const tg = ToolGroupManager.getToolGroup(this.toolGroupId);
    if (!tg) return;
    const primary = [{ mouseButton: ToolEnums.MouseBindings.Primary }];
    // In the single layout the crosshair has no other plane to drive, so its choice falls back to window/level.
    const want: PrimaryTool = this.primary === "crosshairs" && this.layout !== "three" ? "window" : this.primary;
    // Annotation tools are passive when not chosen: their annotations stay visible and can still be dragged.
    for (const [kind, name] of Object.entries(ANNOTATION_TOOLS)) {
      if (this.readOnly) tg.setToolEnabled(name); // drawn only, no handles to drag
      else if (kind === want) tg.setToolActive(name, { bindings: primary });
      else tg.setToolPassive(name);
    }
    if (want === "window") tg.setToolActive(WindowLevelTool.toolName, { bindings: primary });
    else tg.setToolPassive(WindowLevelTool.toolName);
    if (want === "crosshairs") tg.setToolActive(LinkedCrosshairsTool.toolName, { bindings: primary });
    // Keep the crosshair lines visible (enabled, not draggable) in the three-plane layout while another tool is chosen.
    else if (this.layout === "three") tg.setToolEnabled(LinkedCrosshairsTool.toolName);
    else tg.setToolDisabled(LinkedCrosshairsTool.toolName);
    this.render();
  }

  // ---- Annotations -------------------------------------------------------------------------------------------
  private newLabel = "";
  private annotationListeners: ((e: AnnotationEvent) => void)[] = [];
  /** Text given to the next annotation drawn (the caller passes the chosen structure's name). */
  setNewAnnotationLabel(text: string) { this.newLabel = text; }
  onAnnotation(f: (e: AnnotationEvent) => void) { this.annotationListeners.push(f); }

  private ownAnnotation(a: { annotationUID?: string; metadata?: { toolName?: string } } | undefined): a is csAnnotationT {
    return !!a?.annotationUID && !!a.metadata?.toolName && a.metadata.toolName in KIND_BY_TOOL;
  }

  private bindAnnotationEvents() {
    const emit = (e: AnnotationEvent) => this.annotationListeners.forEach((f) => f(e));
    const E = ToolEnums.Events;
    eventTarget.addEventListener(E.ANNOTATION_COMPLETED, ((evt: CustomEvent) => {
      const a = evt.detail.annotation;
      if (!this.ownAnnotation(a)) return;
      if (KIND_BY_TOOL[a.metadata.toolName] !== "arrow") a.data.label = this.newLabel;
      const v = this.toViewerAnnotation(a);
      if (v) emit({ type: "completed", uid: v.uid, annotation: v });
      this.render();
    }) as EventListener);
    eventTarget.addEventListener(E.ANNOTATION_MODIFIED, ((evt: CustomEvent) => {
      const a = evt.detail.annotation;
      if (!this.ownAnnotation(a) || this.restoring) return;
      const v = this.toViewerAnnotation(a);
      if (v) emit({ type: "modified", uid: v.uid, annotation: v });
    }) as EventListener);
    eventTarget.addEventListener(E.ANNOTATION_REMOVED, ((evt: CustomEvent) => {
      const a = evt.detail.annotation;
      if (this.ownAnnotation(a) && !this.restoring) emit({ type: "removed", uid: a.annotationUID });
    }) as EventListener);
    eventTarget.addEventListener(E.ANNOTATION_SELECTION_CHANGE, ((evt: CustomEvent) => {
      const uid = (evt.detail.selection as string[] | undefined)?.[0];
      if (uid) emit({ type: "selected", uid });
    }) as EventListener);
  }

  private toViewerAnnotation(a: csAnnotationT): ViewerAnnotation | null {
    const kind = KIND_BY_TOOL[a.metadata.toolName];
    const ct = cache.getVolume(this.ctVolumeId);
    let points: Types.Point3[] = kind === "outline" ? (a.data.contour?.polyline ?? []) : (a.data.handles?.points ?? []);
    if (!ct || !points.length) return null;
    if (points.length > MAX_OUTLINE_POINTS) {
      const step = points.length / MAX_OUTLINE_POINTS;
      points = Array.from({ length: MAX_OUTLINE_POINTS }, (_, i) => points[Math.floor(i * step)]);
    }
    const normal = a.metadata.viewPlaneNormal as Types.Point3;
    const plane = (["axial", "coronal", "sagittal"] as Plane[]).find((p) => {
      const n = this.vp(p).getCamera().viewPlaneNormal!;
      return Math.abs(n[0] * normal[0] + n[1] * normal[1] + n[2] * normal[2]) > 0.99;
    }) ?? "axial";
    return {
      uid: a.annotationUID,
      kind,
      plane,
      slice: this.sliceAt(plane, points[0]),
      normal: [...normal] as Types.Point3,
      up: [...(a.metadata.viewUp ?? this.vp(plane).getCamera().viewUp!)] as Types.Point3,
      points: points.map((q) => [q[0], q[1], q[2]] as Types.Point3),
      voxels: points.map((q) => utilities.transformWorldToIndexContinuous(ct.imageData, q) as Types.Point3),
      closed: kind === "outline" ? !!a.data.contour?.closed : undefined,
      label: (kind === "arrow" ? a.data.text : a.data.label) || undefined,
    };
  }

  /** Slice index (as the viewport counts) of the slice in `plane` that contains a patient-space point. */
  private sliceAt(plane: Plane, world: Types.Point3): number {
    const vp = this.vp(plane);
    const cam = vp.getCamera();
    const n = cam.viewPlaneNormal!, f = cam.focalPoint!;
    const d = (world[0] - f[0]) * n[0] + (world[1] - f[1]) * n[1] + (world[2] - f[2]) * n[2];
    const ct = cache.getVolume(this.ctVolumeId)!;
    // Slice spacing along the normal, as Cornerstone computes it (on a grid-aligned plane: that voxel axis's spacing).
    const spacing = utilities.getSpacingInNormalDirection(ct, n);
    // Slice indices increase along the view-plane normal (checked against label extents in all three planes;
    // annotations alone could not show the sign, because they lie on the current slice where d is 0).
    const idx = vp.getSliceIndex() + Math.round(d / spacing);
    return Math.max(0, Math.min(vp.getNumberOfSlices() - 1, idx));
  }

  private restoring = false;
  /**
   * Put saved annotations back on the views. Geometry comes from patient-space points, so it lines up whatever the
   * current zoom, pan or layout. Returns the uids actually added.
   */
  addAnnotations(list: ViewerAnnotation[]): string[] {
    const FoR = this.vp("axial").getFrameOfReferenceUID();
    const added: string[] = [];
    this.restoring = true;
    try {
      for (const v of list) {
        const toolName = ANNOTATION_TOOLS[v.kind];
        if (!toolName || !v.points.length) continue;
        const pts = v.points.map((p) => [...p] as Types.Point3);
        const data: Record<string, unknown> = v.kind === "outline"
          ? { contour: { polyline: pts, closed: !!v.closed }, handles: { points: [], activeHandleIndex: null, textBox: textBox() }, label: v.label ?? "", cachedStats: {} }
          : { handles: { points: pts, activeHandleIndex: null, textBox: textBox() }, label: v.label ?? "", text: v.kind === "arrow" ? v.label ?? "" : undefined, cachedStats: {} };
        const ann = {
          annotationUID: v.uid,
          highlighted: false,
          invalidated: true,
          isLocked: false,
          isVisible: true,
          metadata: {
            toolName,
            FrameOfReferenceUID: FoR,
            viewPlaneNormal: [...v.normal] as Types.Point3,
            viewUp: [...v.up] as Types.Point3,
            referencedImageId: this.referencedImageIdFor(v.plane, pts[0]),
            volumeId: this.ctVolumeId,
          },
          data,
        };
        csAnnotation.state.addAnnotation(ann as never, FoR);
        added.push(v.uid);
      }
    } finally { this.restoring = false; }
    this.render();
    return added;
  }

  /** Cornerstone decides which slice shows an annotation from its referenced image id; find the one for a point. */
  private referencedImageIdFor(plane: Plane, world: Types.Point3): string | undefined {
    const vp = this.vp(plane) as Types.IVolumeViewport & { getImageIds?: () => string[] };
    const ids = (cache.getVolume(this.ctVolumeId)?.imageIds ?? []) as string[];
    const ct = cache.getVolume(this.ctVolumeId)!;
    // Cornerstone's image ids are the volume's k frames, so only a plane parallel to them (normal along the voxel k
    // axis) has one; the other planes are reformats.
    if (!ids.length || Math.abs(dot(axesOf(ct.direction)[2], vp.getCamera().viewPlaneNormal!)) < 0.99) return undefined;
    const k = Math.round((utilities.transformWorldToIndexContinuous(ct.imageData, world) as number[])[2]);
    return ids[Math.max(0, Math.min(ids.length - 1, k))];
  }

  removeAnnotation(uid: string) {
    this.restoring = true;
    try { csAnnotation.state.removeAnnotation(uid); } finally { this.restoring = false; }
    this.render();
  }
  setAnnotationLabel(uid: string, text: string) {
    const a = csAnnotation.state.getAnnotation(uid) as csAnnotationT | undefined;
    if (!a) return;
    a.data.label = text;
    if (a.metadata.toolName === ArrowAnnotateTool.toolName) a.data.text = text;
    a.invalidated = true;
    this.render();
  }
  selectedAnnotationIds(): string[] { return csAnnotation.selection.getAnnotationsSelected() ?? []; }
  selectAnnotation(uid: string) { csAnnotation.selection.setAnnotationSelected(uid, true, false); this.render(); }

  /** Move every plane through a patient-space point (the crosshair follows). Makes `plane` the active plane. */
  async goTo(world: Types.Point3, plane?: Plane) {
    if (plane) this.setActive(plane);
    for (const p of PLANES) {
      const vp = this.vp(p);
      const cam = vp.getCamera();
      const n = cam.viewPlaneNormal!, f = cam.focalPoint!;
      const d = (world[0] - f[0]) * n[0] + (world[1] - f[1]) * n[1] + (world[2] - f[2]) * n[2];
      const shift = n.map((c) => c * d) as Types.Point3;
      vp.setCamera({ focalPoint: f.map((c, i) => c + shift[i]) as Types.Point3, position: cam.position!.map((c, i) => c + shift[i]) as Types.Point3 });
      await this.setSlice(this.sliceIndex(p), p);
    }
    this.render();
  }

  sliceCount(p: Plane = this.active): number { return this.vp(p).getNumberOfSlices(); }
  sliceIndex(p: Plane = this.active): number { return this.vp(p).getSliceIndex(); }
  async setSlice(index: number, p: Plane = this.active) {
    const n = this.sliceCount(p);
    await utilities.jumpToSlice(this.el(p), { imageIndex: Math.max(0, Math.min(n - 1, Math.round(index))) });
  }

  /** Window/level (Hounsfield units on CT, signal units on MRI), applied to all planes. */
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

  /** For drawing over a plane: a point's distance from the slice shown (mm), its canvas position, and the scale. */
  projection(p: Plane) {
    const vp = this.vp(p);
    const cam = vp.getCamera();
    const n = cam.viewPlaneNormal!, f = cam.focalPoint!, up = cam.viewUp!;
    const a = vp.worldToCanvas(f), b = vp.worldToCanvas([f[0] + up[0] * 10, f[1] + up[1] * 10, f[2] + up[2] * 10]);
    return {
      distance: (q: Types.Point3) => (q[0] - f[0]) * n[0] + (q[1] - f[1]) * n[1] + (q[2] - f[2]) * n[2],
      toCanvas: (q: Types.Point3) => vp.worldToCanvas(q) as [number, number],
      pxPerMm: Math.hypot(b[0] - a[0], b[1] - a[1]) / 10,
    };
  }

  /** Label value and image value (CT number or MR signal) under a canvas position (CSS pixels relative to that plane's element). */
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
    const st = this.labelStats().get(value);
    if (!st) return false;
    // Each plane slides along its own normal to the centroid; nothing pans, the crosshair marks the point.
    await this.goTo(this.indexToWorld(st.centroid));
    return true;
  }

  /**
   * First and last slice (as the viewer counts in that plane) that contain a label, from its voxel bounding box.
   * Null if the label is empty or the labels are not loaded.
   */
  labelSliceRange(value: number, p: Plane = this.active): [number, number] | null {
    const st = this.labelStats().get(value);
    if (!st) return null;
    const a = this.sliceAt(p, this.indexToWorld(st.min)), b = this.sliceAt(p, this.indexToWorld(st.max));
    return [Math.min(a, b), Math.max(a, b)];
  }

  /** Move every plane through a voxel of the loaded image (e.g. a case's starting point). */
  async goToVoxel(ijk: [number, number, number]) { await this.goTo(this.indexToWorld(ijk as Types.Point3)); }
  private indexToWorld(ijk: Types.Point3): Types.Point3 {
    const lab = cache.getVolume(this.labelVolumeId!)!;
    return utilities.transformIndexToWorld(lab.imageData, ijk) as Types.Point3;
  }

  private stats?: Map<number, { centroid: Types.Point3; min: Types.Point3; max: Types.Point3 }>;
  /** One pass over the label array: voxel-index centroid and bounding box of every label value (cached). */
  private labelStats(): Map<number, { centroid: Types.Point3; min: Types.Point3; max: Types.Point3 }> {
    if (this.stats) return this.stats;
    const lab = this.labelVolumeId ? cache.getVolume(this.labelVolumeId) : null;
    if (!lab) return new Map();
    const [nx, ny] = lab.dimensions;
    const data = lab.voxelManager.getCompleteScalarDataArray() as ArrayLike<number>;
    // per value: sum i, j, k, count, min i, j, k, max i, j, k
    const acc = new Map<number, number[]>();
    for (let idx = 0; idx < data.length; idx++) {
      const v = data[idx];
      if (!v) continue;
      const i = idx % nx, j = Math.floor(idx / nx) % ny, k = Math.floor(idx / (nx * ny));
      let a = acc.get(v);
      if (!a) { a = [0, 0, 0, 0, i, j, k, i, j, k]; acc.set(v, a); }
      a[0] += i; a[1] += j; a[2] += k; a[3]++;
      if (i < a[4]) a[4] = i; if (j < a[5]) a[5] = j; if (k < a[6]) a[6] = k;
      if (i > a[7]) a[7] = i; if (j > a[8]) a[8] = j; if (k > a[9]) a[9] = k;
    }
    this.stats = new Map([...acc].map(([v, a]) => [v, {
      centroid: [a[0] / a[3], a[1] / a[3], a[2] / a[3]] as Types.Point3,
      min: [a[4], a[5], a[6]] as Types.Point3,
      max: [a[7], a[8], a[9]] as Types.Point3,
    }]));
    return this.stats;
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

type csAnnotationT = {
  annotationUID: string;
  invalidated?: boolean;
  metadata: { toolName: string; viewPlaneNormal: Types.Point3; viewUp?: Types.Point3 };
  data: {
    label?: string;
    text?: string;
    handles?: { points: Types.Point3[] };
    contour?: { polyline: Types.Point3[]; closed: boolean };
  };
};

function textBox() {
  return { hasMoved: false, worldPosition: [0, 0, 0], worldBoundingBox: { topLeft: [0, 0, 0], topRight: [0, 0, 0], bottomLeft: [0, 0, 0], bottomRight: [0, 0, 0] } };
}
