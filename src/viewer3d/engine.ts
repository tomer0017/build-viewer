import * as THREE from 'three';
import {
  Clipper, Components, FragmentsManager, Hider, OrthoPerspectiveCamera, SimpleRenderer, SimpleScene, Worlds, type SimpleWorld,
} from '@thatopen/components';
import { Highlighter } from '@thatopen/components-front';
import { RenderedFaces, SnappingClass, type FragmentsModel } from '@thatopen/fragments';
import workerUrl from '@thatopen/fragments/worker?worker&url';
import { AppError } from '../domain/errors.ts';
import type { CameraState, SectionAxis, SectionState } from '../storage/types.ts';

type SteelWorld = SimpleWorld<SimpleScene, OrthoPerspectiveCamera, SimpleRenderer>;
export type StandardView = '3d' | 'top' | 'front' | 'side';
export interface PickedPoint { id: number; point: THREE.Vector3; snapped: boolean }
interface Hit { id: number; point: THREE.Vector3; caught: SnappingClass | undefined }
/** Parts of the view covered by panels, in CSS pixels. What is framed goes in the free part. */
export interface Insets { left: number; right: number; top: number; bottom: number }

const SELECT = 'select';
const COLORS = { background: 0xeef2f6, selected: 0xf26a1b } as const;
/** A long lens: columns stand upright and lengths can be compared by eye, nearly as on a drawing. */
const FIELD_OF_VIEW = 32;
/** A finger is never perfectly still. Below this it is a tap, above it a drag. */
const TAP = { mouse: 5, touch: 12, milliseconds: 600 } as const;

const boxOf = (c: number[]) => new THREE.Box3(new THREE.Vector3(c[0], c[1], c[2]), new THREE.Vector3(c[3], c[4], c[5]));

/**
 * The 3D view: one model, built from That Open's components.
 *
 * It draws only when something changed. A tablet lying open on a drawing table
 * all day should not drain its battery showing the same picture.
 */
export class ModelEngine {
  private readonly components = new Components();
  private readonly world: SteelWorld;
  private readonly fragments: FragmentsManager;
  private readonly highlighter: Highlighter;
  private readonly cleanup: (() => void)[] = [];
  private readonly planes = new Map<SectionAxis, string>();
  private readonly frameListeners = new Set<() => void>();
  private model: FragmentsModel | null = null;
  private drawUntil = 0;
  private visible: Uint8Array | null = null;
  private casting: Promise<unknown> = Promise.resolve();
  private slowFrames = 0;
  private lastFrame = 0;
  private moving = false;
  private disposed = false;
  private readonly fullRatio = Math.min(window.devicePixelRatio || 1, 2);
  /** Asked each time something is framed, because panels come and go. */
  insets: () => Insets = () => ({ left: 0, right: 0, top: 0, bottom: 0 });
  /** What "the whole model" means. Set from the index, so stray geometry can be left out. */
  box: number[] | null = null;

  onTap: ((x: number, y: number, touch: boolean) => void) | null = null;
  /** The camera came to rest: a good moment to remember the view. */
  onRest: (() => void) | null = null;
  onContextLost: (() => void) | null = null;

  constructor(container: HTMLElement) {
    const probe = document.createElement('canvas').getContext('webgl2');
    if (!probe) throw new AppError('graphics_unavailable');
    probe.getExtension('WEBGL_lose_context')?.loseContext();

    this.world = this.components.get(Worlds).create<SimpleScene, OrthoPerspectiveCamera, SimpleRenderer>();
    this.world.scene = new SimpleScene(this.components);
    this.world.renderer = new SimpleRenderer(this.components, container, { antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.world.camera = new OrthoPerspectiveCamera(this.components);
    this.world.renderer.showLogo = false;
    this.world.renderer.mode = 0; // draw on demand
    this.world.renderer.three.setPixelRatio(this.fullRatio);
    this.setupScene();
    this.components.init();

    this.fragments = this.components.get(FragmentsManager);
    this.fragments.init(workerUrl, { maxWorkers: 2 });

    this.highlighter = this.components.get(Highlighter);
    this.highlighter.setup({
      world: this.world,
      autoHighlightOnClick: false,
      selectMaterialDefinition: { color: new THREE.Color(COLORS.selected), renderedFaces: RenderedFaces.TWO, opacity: 1, transparent: false },
    });

    this.setupControls();
    this.setupPointer();
  }

  // --- Setting up

  private setupScene() {
    const scene = this.world.scene;
    scene.setup({ backgroundColor: new THREE.Color(COLORS.background) });
    scene.deleteAllLights();
    // Soft light from everywhere keeps undersides readable; two weak suns give edges.
    const sky = new THREE.HemisphereLight(0xffffff, 0x8796a6, 1.75);
    const sun = new THREE.DirectionalLight(0xffffff, 1.9);
    sun.position.set(6, 12, 8);
    const back = new THREE.DirectionalLight(0xdfe9f5, 0.7);
    back.position.set(-8, 4, -9);
    scene.three.add(sky, sun, back);
  }

  private setupControls() {
    const { camera } = this.world;
    const { controls } = camera;
    camera.threePersp.fov = FIELD_OF_VIEW;
    camera.threePersp.updateProjectionMatrix();
    controls.dollyToCursor = true;
    controls.smoothTime = 0.18;
    controls.draggingSmoothTime = 0.06;
    camera.orbitMinDistance = 0.15;
    camera.orbitMaxDistance = Infinity;
    camera.projection.matchOrthoDistanceEnabled = true;

    const moved = () => { this.moving = true; this.draw(120); void this.fragments.core.update(); };
    const rested = () => {
      this.moving = false;
      this.setRatio(this.fullRatio);
      void this.fragments.core.update(true).then(() => this.draw(400));
      this.onRest?.();
    };
    controls.addEventListener('update', moved);
    controls.addEventListener('rest', rested);
    camera.projection.onChanged.add(() => {
      if (this.model) this.model.useCamera(camera.three);
      this.draw(400);
    });

    const renderer = this.world.renderer!;
    renderer.onBeforeUpdate.add(() => this.watchFrameRate());
    renderer.onAfterUpdate.add(() => { for (const listener of this.frameListeners) listener(); });
    renderer.onResize.add(() => { this.draw(300); if (this.model) void this.fragments.core.update(true); });

    const canvas = renderer.three.domElement;
    const lost = (event: Event) => { event.preventDefault(); this.onContextLost?.(); };
    canvas.addEventListener('webglcontextlost', lost);
    this.cleanup.push(() => canvas.removeEventListener('webglcontextlost', lost));

    let frame = 0;
    const tick = () => {
      frame = requestAnimationFrame(tick);
      if (performance.now() < this.drawUntil) renderer.needsUpdate = true;
    };
    tick();
    this.cleanup.push(() => cancelAnimationFrame(frame));
  }

  /** While the picture moves on a slow device, draw fewer pixels. Sharp again as soon as it rests. */
  private watchFrameRate() {
    const now = performance.now();
    const gap = now - this.lastFrame;
    this.lastFrame = now;
    if (!this.moving || gap > 400) return;
    this.slowFrames = Math.max(0, Math.min(30, this.slowFrames + (gap > 36 ? 1 : -0.5)));
    if (this.slowFrames > 8) this.setRatio(Math.max(0.85, this.fullRatio * 0.55));
  }

  private setRatio(ratio: number) {
    const three = this.world.renderer!.three;
    if (Math.abs(three.getPixelRatio() - ratio) > 0.01) three.setPixelRatio(ratio);
  }

  private setupPointer() {
    const canvas = this.canvas;
    canvas.style.touchAction = 'none';
    canvas.style.display = 'block';
    let start: { x: number; y: number; time: number; id: number } | null = null;
    let fingers = 0;

    const down = (event: PointerEvent) => {
      fingers++;
      start = fingers === 1 && event.button === 0 ? { x: event.clientX, y: event.clientY, time: performance.now(), id: event.pointerId } : null;
      // Turn around what is under the finger, so the piece being looked at stays in view.
      if (start) void this.pivotAt(event.clientX, event.clientY, event.pointerId, () => start?.id === event.pointerId);
    };
    const up = (event: PointerEvent) => {
      fingers = Math.max(0, fingers - 1);
      const from = start;
      start = null;
      if (!from || from.id !== event.pointerId || performance.now() - from.time > TAP.milliseconds) return;
      const limit = event.pointerType === 'mouse' ? TAP.mouse : TAP.touch;
      if (Math.hypot(event.clientX - from.x, event.clientY - from.y) <= limit) this.onTap?.(event.clientX, event.clientY, event.pointerType !== 'mouse');
    };
    const cancel = () => { fingers = Math.max(0, fingers - 1); start = null; };
    canvas.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    this.cleanup.push(() => {
      canvas.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    });
  }

  private async pivotAt(x: number, y: number, _pointer: number, stillDown: () => boolean) {
    const hit = await this.cast(x, y);
    if (hit && stillDown() && !this.disposed) this.world.camera.controls.setOrbitPoint(hit.point.x, hit.point.y, hit.point.z);
  }

  // --- Basics

  get canvas(): HTMLCanvasElement { return this.world.renderer!.three.domElement; }
  get scene(): THREE.Scene { return this.world.scene.three; }
  get camera(): THREE.PerspectiveCamera | THREE.OrthographicCamera { return this.world.camera.three; }
  get raw(): FragmentsModel | null { return this.model; }

  /** Keep drawing for a while: long enough for the worker to deliver what changed. */
  draw(milliseconds = 250) { this.drawUntil = Math.max(this.drawUntil, performance.now() + milliseconds); }

  /** Called after every drawn frame, for labels that follow points in the model. */
  onFrame(listener: () => void): () => void {
    this.frameListeners.add(listener);
    this.draw();
    return () => this.frameListeners.delete(listener);
  }

  async load(bytes: ArrayBuffer | Uint8Array, modelId: string, onProgress?: (progress: number) => void): Promise<void> {
    const model = await this.fragments.core.load(bytes, {
      modelId,
      camera: this.camera,
      onProgress: (event) => onProgress?.(event.stage === 'done' ? 1 : event.progress * 0.9),
    });
    if (this.disposed) return;
    this.model = model;
    this.scene.add(model.object);
    const redraw = () => this.draw(200);
    model.tiles.onItemSet.add(redraw);
    model.tiles.onItemDeleted.add(redraw);
    model.onViewUpdated.add(redraw);

    const size = model.box.getSize(new THREE.Vector3()).length() || 10;
    for (const camera of [this.world.camera.threePersp, this.world.camera.threeOrtho]) {
      camera.near = camera === this.world.camera.threePersp ? Math.max(0.05, size / 3000) : -size * 4;
      camera.far = size * 12;
      camera.updateProjectionMatrix();
    }
    await this.fragments.core.update(true);
    this.draw(800);
  }

  /** Resolves when everything in view has been drawn at full detail. */
  async settled(): Promise<void> {
    await this.fragments.core.update(true);
    this.draw(200);
    await new Promise((resolve) => setTimeout(resolve, 60));
    await this.fragments.core.update(true);
    this.draw(200);
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    for (const clean of this.cleanup) clean();
    this.frameListeners.clear();
    this.onTap = this.onRest = this.onContextLost = null;
    this.model = null;
    // Frees geometry, materials, the worker threads and the graphics context.
    this.components.dispose();
  }

  // --- Choosing

  /**
   * What is under a point of the screen. The library writes every answer into
   * the same object, so it is copied at once, and only one is asked at a time.
   */
  private cast(x: number, y: number, snap = false): Promise<Hit | null> {
    const ask = async (): Promise<Hit | null> => {
      if (!this.model || this.disposed) return null;
      const hit = await this.fragments.raycast({
        camera: this.camera, mouse: new THREE.Vector2(x, y), dom: this.canvas,
        ...(snap ? { snappingClasses: [SnappingClass.POINT, SnappingClass.LINE] } : {}),
      });
      return hit ? { id: hit.localId, point: hit.point.clone(), caught: hit.snappingClass } : null;
    };
    const answer = this.casting.then(ask, ask);
    this.casting = answer;
    return answer;
  }

  async pick(x: number, y: number, touch = false): Promise<PickedPoint | null> {
    // Thin rods and angles are easy to miss with a finger: look a little around it as well.
    for (const [dx, dy] of touch ? [[0, 0], [-10, 0], [10, 0], [0, -10], [0, 10]] : [[0, 0]]) {
      const hit = await this.cast(x + dx, y + dy);
      if (hit) return { id: hit.id, point: hit.point, snapped: false };
    }
    return null;
  }

  /** A point for measuring: the closest corner first, then an edge, then the surface itself. */
  async pickPoint(x: number, y: number, touch = false): Promise<PickedPoint | null> {
    const reach = touch ? 14 : 6;
    const rect = this.canvas.getBoundingClientRect();
    const hits: (Hit & { away: number; depth: number })[] = [];
    const ahead = this.camera.getWorldDirection(new THREE.Vector3());
    for (const [dx, dy] of [[0, 0], [-reach, 0], [reach, 0], [0, -reach], [0, reach]]) {
      const hit = await this.cast(x + dx, y + dy, true);
      if (!hit) continue;
      const at = this.project(hit.point);
      hits.push({ ...hit, away: Math.hypot(at.x + rect.left - x, at.y + rect.top - y), depth: hit.point.clone().sub(this.camera.position).dot(ahead) });
    }
    // Of two edges at the same spot on the screen, the one in front is the one that was meant.
    hits.sort((a, b) => Math.round(a.away / 2) - Math.round(b.away / 2) || a.depth - b.depth);
    const corner = hits.find((h) => h.caught === SnappingClass.POINT && h.away <= reach + 4);
    const best = corner ?? hits.find((h) => h.caught === SnappingClass.LINE && h.away <= reach) ?? null;
    if (best) return { id: best.id, point: best.point, snapped: best === corner };
    // Nothing to catch nearby: the exact spot that was touched.
    const spot = await this.cast(x, y);
    return spot && { id: spot.id, point: spot.point, snapped: false };
  }

  /** So the interface can hold plain numbers and never needs the 3D library itself. */
  vector(p: readonly number[]): THREE.Vector3 { return new THREE.Vector3(p[0], p[1], p[2]); }

  /** Where a point of the model is on the canvas, in CSS pixels. */
  project(point: THREE.Vector3): { x: number; y: number; behind: boolean } {
    const at = point.clone().project(this.camera);
    return { x: ((at.x + 1) / 2) * this.canvas.clientWidth, y: ((1 - at.y) / 2) * this.canvas.clientHeight, behind: at.z > 1 };
  }

  async select(ids: number[]): Promise<void> {
    if (!this.model) return;
    if (ids.length === 0) await this.highlighter.clear(SELECT);
    else await this.highlighter.highlightByID(SELECT, { [this.model.modelId]: new Set(ids) }, true, false);
    this.draw(500);
  }

  /** Everything except these becomes see-through. Null brings it all back. */
  async ghostAllBut(ids: number[] | null): Promise<void> {
    if (!this.model) return;
    if (ids) await this.model.setGhostItems(ids, true); else this.model.clearGhost();
    this.draw(500);
  }

  /** Shows exactly the given rows. Only what changed since last time is sent to the worker. */
  async setVisible(rows: Uint8Array, idOf: (row: number) => number): Promise<void> {
    if (!this.model) return;
    const before = this.visible;
    const show: number[] = [];
    const hide: number[] = [];
    for (let row = 0; row < rows.length; row++) {
      const was = before ? before[row] : 1;
      if (rows[row] !== was) (rows[row] ? show : hide).push(idOf(row));
    }
    this.visible = rows.slice();
    const hider = this.components.get(Hider);
    const modelId = this.model.modelId;
    if (hide.length > 0) await hider.set(false, { [modelId]: new Set(hide) });
    if (show.length > 0) await hider.set(true, { [modelId]: new Set(show) });
    this.draw(600);
  }

  // --- Camera

  async fitAll(animate = true): Promise<void> {
    if (this.model) await this.frame(this.whole(), animate, 0.04);
  }

  /** min and max corners, in metres. Leaves room around small pieces so their surroundings stay in view. */
  async fitCorners(corners: number[], animate = true, tight = false): Promise<void> {
    await this.frame(boxOf(corners), animate, tight ? 0.04 : 0.55);
  }

  /** Looks at a box from the current direction, or the given one, as close as it can and still show all of it. */
  private async frame(box: THREE.Box3, animate: boolean, margin: number, direction?: [azimuth: number, polar: number]): Promise<void> {
    if (box.isEmpty() || this.disposed) return;
    const { controls } = this.world.camera;
    // Where the camera is heading, not where it happens to be: buttons may be pressed faster than it moves.
    const heading = controls.getSpherical(new THREE.Spherical());
    const [azimuth, polar] = direction ?? [heading.theta, heading.phi];
    const centre = box.getCenter(new THREE.Vector3());
    // Camera axes, from the same angles the controls use.
    const back = new THREE.Vector3().setFromSphericalCoords(1, polar, azimuth);
    const right = new THREE.Vector3(Math.cos(azimuth), 0, -Math.sin(azimuth));
    const up = new THREE.Vector3().crossVectors(back, right).normalize();

    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    const { left, top, right: end, bottom } = this.insets();
    // The free part of the view, in -1..1 screen coordinates.
    const free = {
      x0: -1 + (2 * Math.min(left, width * 0.45)) / width, x1: 1 - (2 * Math.min(end, width * 0.45)) / width,
      y0: -1 + (2 * Math.min(bottom, height * 0.6)) / height, y1: 1 - (2 * Math.min(top, height * 0.3)) / height,
    };
    const tanV = Math.tan(THREE.MathUtils.degToRad(this.world.camera.threePersp.fov / 2));
    const tanH = tanV * (width / height);

    let [xHigh, xLow, yHigh, yLow, nearest] = [-Infinity, Infinity, -Infinity, Infinity, -Infinity];
    let [flatX, flatY] = [0, 0];
    const grow = 1 + margin;
    const corner = new THREE.Vector3();
    const least = 0.35;
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(centre);
      const x = Math.sign(corner.dot(right)) * Math.max(Math.abs(corner.dot(right)) * grow, least);
      const y = Math.sign(corner.dot(up)) * Math.max(Math.abs(corner.dot(up)) * grow, least);
      const depth = -corner.dot(back);
      xHigh = Math.max(xHigh, x - free.x1 * tanH * depth); xLow = Math.min(xLow, x - free.x0 * tanH * depth);
      yHigh = Math.max(yHigh, y - free.y1 * tanV * depth); yLow = Math.min(yLow, y - free.y0 * tanV * depth);
      nearest = Math.max(nearest, -depth);
      flatX = Math.max(flatX, Math.abs(x)); flatY = Math.max(flatY, Math.abs(y));
    }
    const distance = Math.max((xHigh - xLow) / (tanH * (free.x1 - free.x0)), (yHigh - yLow) / (tanV * (free.y1 - free.y0)), nearest + 0.3);

    let shiftX = (xHigh - free.x1 * tanH * distance + xLow - free.x0 * tanH * distance) / 2;
    let shiftY = (yHigh - free.y1 * tanV * distance + yLow - free.y0 * tanV * distance) / 2;
    let zoom = 1;
    if (this.orthographic) {
      const camera = this.world.camera.threeOrtho;
      const w = camera.right - camera.left;
      const h = camera.top - camera.bottom;
      zoom = Math.min((w * (free.x1 - free.x0)) / 2 / (2 * flatX), (h * (free.y1 - free.y0)) / 2 / (2 * flatY));
      shiftX = (-(free.x0 + free.x1) / 2) * (w / 2 / zoom);
      shiftY = (-(free.y0 + free.y1) / 2) * (h / 2 / zoom);
    }

    const eye = centre.clone().addScaledVector(back, distance);
    controls.normalizeRotations();
    // Turning continues around the piece itself, even when it sits off-centre beside a panel.
    void controls.setFocalOffset(shiftX, -shiftY, 0, animate);
    if (this.orthographic) void controls.zoomTo(zoom, animate);
    await controls.setLookAt(eye.x, eye.y, eye.z, centre.x, centre.y, centre.z, animate);
    this.draw(400);
  }

  async setView(view: StandardView, corners: number[] | null, animate = true): Promise<void> {
    if (!this.model) return;
    const level = Math.PI / 2;
    const direction: [number, number] = view === 'top' ? [0, 0.0001] : view === 'front' ? [0, level] : view === 'side' ? [level, level] : [Math.PI / 5, Math.PI / 3];
    await this.frame(corners ? boxOf(corners) : this.whole(), animate, corners ? 0.55 : 0.04, direction);
  }

  private whole(): THREE.Box3 { return this.box ? boxOf(this.box) : this.model!.box; }

  /** The part of the canvas a box covers, in CSS pixels. Null when some of it is behind the camera. */
  private onScreen(box: THREE.Box3): { x0: number; x1: number; y0: number; y1: number } | null {
    const out = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (let i = 0; i < 8; i++) {
      const at = this.project(new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
      if (at.behind) return null;
      out.x0 = Math.min(out.x0, at.x); out.x1 = Math.max(out.x1, at.x);
      out.y0 = Math.min(out.y0, at.y); out.y1 = Math.max(out.y1, at.y);
    }
    return out;
  }

  /**
   * Brings a box out from under a panel, or back into a view that became smaller.
   * It slides the view, and steps back only when the box doesn't fit. The angle
   * stays as it was. Returns false when nothing had to move.
   */
  async reveal(corners: number[]): Promise<boolean> {
    if (!this.model || this.disposed) return false;
    const box = boxOf(corners);
    const isPoint = box.getSize(new THREE.Vector3()).length() < 1e-6;
    const pad = isPoint ? 40 : 20;
    const { left, right, top, bottom } = this.insets();
    const [width, height] = [this.canvas.clientWidth, this.canvas.clientHeight];
    const free = { x0: left + pad, x1: width - right - pad, y0: top + pad, y1: height - bottom - pad };
    if (free.x1 - free.x0 < 40 || free.y1 - free.y0 < 40) return false;
    const at = this.onScreen(box);
    if (!at || at.x1 - at.x0 > free.x1 - free.x0 || at.y1 - at.y0 > free.y1 - free.y0) {
      if (isPoint) return false;
      await this.frame(box, true, 0.2);
      return true;
    }
    const dx = Math.max(0, free.x0 - at.x0) - Math.max(0, at.x1 - free.x1);
    const dy = Math.max(0, free.y0 - at.y0) - Math.max(0, at.y1 - free.y1);
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return false;
    const camera = this.camera;
    const metres = camera instanceof THREE.PerspectiveCamera
      ? (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.abs(box.getCenter(new THREE.Vector3()).sub(camera.position).dot(camera.getWorldDirection(new THREE.Vector3())))) / height
      : (camera.top - camera.bottom) / camera.zoom / height;
    await this.world.camera.controls.truck(-dx * metres, -dy * metres, true);
    return true;
  }

  /** One step closer or further, for people who don't pinch. */
  zoomBy(factor: number): void {
    const { controls } = this.world.camera;
    if (this.orthographic) void controls.zoomTo(this.camera.zoom * factor, true);
    else void controls.dollyTo(Math.max(0.2, controls.getSpherical(new THREE.Spherical()).radius / factor), true);
    this.draw(400);
  }

  /** Arrow keys: turn the model in small steps. */
  turn(azimuth: number, polar: number): void {
    void this.world.camera.controls.rotate(azimuth, polar, true);
    this.draw(400);
  }

  get orthographic(): boolean { return this.world.camera.projection.current === 'Orthographic'; }
  async setOrthographic(on: boolean): Promise<void> {
    if (on === this.orthographic) return;
    const { controls, projection } = this.world.camera;
    // Any movement ends here, because the size of the new picture is taken from where the camera stands.
    const [p, t, o] = [controls.getPosition(new THREE.Vector3()), controls.getTarget(new THREE.Vector3()), controls.getFocalOffset(new THREE.Vector3())];
    void controls.setLookAt(p.x, p.y, p.z, t.x, t.y, t.z, false);
    void controls.setFocalOffset(o.x, o.y, o.z, false);
    controls.update(0);
    this.camera.updateMatrixWorld();
    await projection.set(on ? 'Orthographic' : 'Perspective');
    void this.fragments.core.update(true);
    this.draw(500);
    // The camera itself may not have moved at all, and the choice still has to be remembered.
    this.onRest?.();
  }

  get cameraState(): CameraState {
    const { controls } = this.world.camera;
    return {
      position: controls.getPosition(new THREE.Vector3()).toArray(),
      target: controls.getTarget(new THREE.Vector3()).toArray(),
      offset: controls.getFocalOffset(new THREE.Vector3()).toArray(),
      orthographic: this.orthographic,
      zoom: this.camera.zoom,
      height: this.world.camera.threeOrtho.top - this.world.camera.threeOrtho.bottom,
    };
  }

  /** Whether the camera is still where it was. */
  isAt(state: CameraState): boolean {
    const now = this.cameraState;
    const near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 1e-3);
    return now.orthographic === state.orthographic && near(now.position, state.position) && near(now.target, state.target) && near(now.offset, state.offset) && Math.abs(now.zoom - state.zoom) < 1e-3;
  }

  async restoreCamera(state: CameraState): Promise<void> {
    const { controls } = this.world.camera;
    const [p, t, o] = [state.position, state.target, state.offset ?? [0, 0, 0]];
    if (![...p, ...t, ...o].every(Number.isFinite) || p.length !== 3 || t.length !== 3 || o.length !== 3) return;
    await controls.setLookAt(p[0], p[1], p[2], t[0], t[1], t[2], false);
    await controls.setFocalOffset(o[0], o[1], o[2], false);
    controls.update(0);
    if (state.orthographic) {
      await this.setOrthographic(true);
      // The same number of metres from top to bottom as when it was saved.
      const camera = this.world.camera.threeOrtho;
      if (state.zoom > 0 && state.height > 0) await controls.zoomTo((camera.top - camera.bottom) / (state.height / state.zoom), false);
      await controls.setLookAt(p[0], p[1], p[2], t[0], t[1], t[2], false);
    }
    this.draw(500);
  }

  /** Stops drawing while the view is covered by a drawing. Everything stays loaded and in place. */
  set active(on: boolean) {
    this.world.renderer!.enabled = on;
    if (on) { void this.fragments.core.update(true); this.draw(500); }
  }

  // --- Sections

  /** Cuts the model. The arrow points at the part that is taken away. */
  setSections(sections: SectionState[]): void {
    const clipper = this.components.get(Clipper);
    clipper.enabled = true;
    const wanted = new Set(sections.map((s) => s.axis));
    for (const [axis, id] of this.planes) if (!wanted.has(axis)) { void clipper.delete(this.world, id); this.planes.delete(axis); }
    for (const { axis, at, flipped } of sections) {
      const normal = new THREE.Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0).multiplyScalar(flipped ? 1 : -1);
      const point = new THREE.Vector3(axis === 'x' ? at : 0, axis === 'y' ? at : 0, axis === 'z' ? at : 0);
      const known = this.planes.get(axis);
      const plane = known === undefined ? undefined : clipper.list.get(known);
      if (plane) plane.setFromNormalAndCoplanarPoint(normal, point);
      else {
        const id = clipper.createFromNormalAndCoplanarPoint(this.world, normal, point);
        this.planes.set(axis, id);
        const created = clipper.list.get(id);
        // The slider moves the cut; dragging handles in 3D are hard to hit with a finger.
        if (created) created.visible = false;
      }
    }
    this.model?.useClippingPlanes(this.world.renderer!.three.clippingPlanes);
    void this.fragments.core.update(true);
    this.draw(400);
  }

  // --- Picture

  /** A picture of what is on screen now, for the library card. */
  async capture(width: number, height: number): Promise<Blob | null> {
    const renderer = this.world.renderer!.three;
    renderer.render(this.scene, this.camera);
    const source = renderer.domElement;
    const target = document.createElement('canvas');
    target.width = width;
    target.height = height;
    const context = target.getContext('2d');
    if (!context || source.width === 0) return null;
    const scale = Math.max(width / source.width, height / source.height);
    const w = source.width * scale;
    const h = source.height * scale;
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, (width - w) / 2, (height - h) / 2, w, h);
    return new Promise((resolve) => target.toBlob(resolve, 'image/webp', 0.86));
  }
}
