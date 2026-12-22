import type { PDFPageProxy, RenderTask } from 'pdfjs-dist';
import type { SheetView } from '../storage/types.ts';
import type { Sheet } from './pdf.ts';

/** Pixels in the whole-page picture. Larger canvases fail without a word on some tablets. */
const BASE_PIXELS = 7_000_000;
const DETAIL_PIXELS = 12_000_000;
/** Screen pixels per point of paper at the closest zoom: enough to read the smallest dimension text. */
const CLOSEST = 24;
const EDGE = 48;

type Spot = { x: number; y: number };
const clamp = (v: number, low: number, high: number) => Math.min(Math.max(v, low), high);

/**
 * A drawing you move like a map. The whole page is drawn once and follows the
 * fingers immediately; when they stop, the visible part is drawn again at full
 * sharpness on top of it. A large sheet never has to exist at full size.
 */
export class SheetCanvas {
  onChange: ((view: SheetView) => void) | null = null;
  onBusy: ((busy: boolean) => void) | null = null;
  onFailure: ((error: unknown) => void) | null = null;

  private readonly box: HTMLElement;
  private readonly sheet: Sheet;
  private base: HTMLCanvasElement;
  private detail: HTMLCanvasElement | null = null;
  /** Where the sharp part sits on the page, in points, and the scale it was drawn at. */
  private detailAt = { x: 0, y: 0, scale: 1 };
  private page: PDFPageProxy | null = null;
  private paper = { width: 1, height: 1 };
  private view: SheetView;
  private fitScale = 1;
  private baseScale = 0;
  private baseTask: RenderTask | null = null;
  private detailTask: RenderTask | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private animation = 0;
  private turn = 0;
  private closed = false;
  private readonly pointers = new Map<number, Spot>();
  private lastTap: (Spot & { time: number }) | null = null;
  private travelled = 0;
  private readonly stops: (() => void)[] = [];
  private readonly calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  constructor(box: HTMLElement, sheet: Sheet, view: SheetView | null) {
    this.box = box;
    this.sheet = sheet;
    this.view = view ? { ...view, page: clamp(Math.round(view.page) || 1, 1, sheet.numPages) } : { type: 'sheet', page: 1, rotation: 0, zoom: 1, centerX: 0.5, centerY: 0.5 };
    this.base = this.layer();
    const watch = new ResizeObserver(() => this.resized());
    watch.observe(box);
    this.stops.push(() => watch.disconnect());
    this.listen();
    void this.open(false);
  }

  get state(): SheetView { return this.view; }

  private layer(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.className = 'sheet-layer';
    canvas.setAttribute('aria-hidden', 'true');
    this.box.append(canvas);
    return canvas;
  }

  // --- Page

  goTo(page: number): void {
    const next = clamp(page, 1, this.sheet.numPages);
    if (next === this.view.page) return;
    this.view = { ...this.view, page: next, zoom: 1, centerX: 0.5, centerY: 0.5 };
    void this.open(true);
  }

  rotate(): void {
    this.view = { ...this.view, rotation: (this.view.rotation + 90) % 360, zoom: 1, centerX: 0.5, centerY: 0.5 };
    void this.open(true);
  }

  private async open(changed: boolean): Promise<void> {
    const turn = ++this.turn;
    this.onBusy?.(true);
    try {
      const page = await this.sheet.getPage(this.view.page);
      if (this.closed || turn !== this.turn) return;
      this.page = page;
      const natural = page.getViewport({ scale: 1, rotation: (page.rotate + this.view.rotation) % 360 });
      this.paper = { width: natural.width, height: natural.height };
      this.dropDetail();
      this.measure();
      if (changed) this.changed();
      await this.drawBase(turn);
    } catch (error) { if (turn === this.turn && !this.closed) this.onFailure?.(error); }
  }

  private measure(): boolean {
    const width = this.box.clientWidth;
    const height = this.box.clientHeight;
    if (width < 2 || height < 2) return false;
    this.fitScale = Math.min((width - 16) / this.paper.width, (height - 16) / this.paper.height);
    this.settle();
    this.place();
    return true;
  }

  private resized(): void {
    if (!this.page || !this.measure()) return;
    const wanted = this.wantedBaseScale();
    if (Math.abs(wanted / this.baseScale - 1) > 0.15) void this.drawBase(this.turn);
    else this.sharpenSoon();
  }

  private wantedBaseScale(): number {
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    const most = Math.sqrt(BASE_PIXELS / (this.paper.width * this.paper.height));
    return Math.min(this.fitScale * ratio, most);
  }

  private async drawBase(turn: number): Promise<void> {
    if (!this.page) return;
    this.baseTask?.cancel();
    const scale = this.wantedBaseScale();
    const canvas = document.createElement('canvas');
    const viewport = this.page.getViewport({ scale, rotation: (this.page.rotate + this.view.rotation) % 360 });
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    this.onBusy?.(true);
    this.baseTask = this.page.render({ canvas, viewport, annotationMode: 1 });
    try {
      await this.baseTask.promise;
    } catch (error) {
      if (/cancel/i.test((error as Error)?.name ?? '')) return;
      throw error;
    }
    if (this.closed || turn !== this.turn) return;
    canvas.className = 'sheet-layer ready';
    canvas.setAttribute('aria-hidden', 'true');
    const old = this.base;
    this.box.prepend(canvas);
    this.base = canvas;
    this.baseScale = scale;
    release(old);
    this.place();
    this.onBusy?.(false);
    this.sharpenSoon();
  }

  // --- Position

  private get scale(): number { return this.fitScale * this.view.zoom; }
  private get closest(): number { return Math.max(4, CLOSEST / this.fitScale); }

  /** Keeps the sheet in view: centred when it is smaller than the window, never pushed out of it when larger. */
  private settle(): void {
    const zoom = clamp(this.view.zoom, 1, this.closest);
    const scale = this.fitScale * zoom;
    const axis = (center: number, paper: number, space: number) => {
      const size = paper * scale;
      if (size <= space) return 0.5;
      const half = (space / 2 - EDGE) / size;
      return clamp(center, half, 1 - half);
    };
    this.view = { ...this.view, zoom, centerX: axis(this.view.centerX, this.paper.width, this.box.clientWidth), centerY: axis(this.view.centerY, this.paper.height, this.box.clientHeight) };
  }

  private corner(): Spot {
    return { x: this.box.clientWidth / 2 - this.view.centerX * this.paper.width * this.scale, y: this.box.clientHeight / 2 - this.view.centerY * this.paper.height * this.scale };
  }

  private place(): void {
    const { x, y } = this.corner();
    if (this.baseScale > 0) this.base.style.transform = `translate(${x}px, ${y}px) scale(${this.scale / this.baseScale})`;
    if (this.detail) this.detail.style.transform = `translate(${x + this.detailAt.x * this.scale}px, ${y + this.detailAt.y * this.scale}px) scale(${this.scale / this.detailAt.scale})`;
  }

  private changed(): void { this.onChange?.(this.view); }

  /** Zooms so that the paper under a point of the screen stays under it. */
  private zoomAround(at: Spot, zoom: number): void {
    const next = clamp(zoom, 1, this.closest);
    const { x, y } = this.corner();
    const paperX = (at.x - x) / this.scale;
    const paperY = (at.y - y) / this.scale;
    const scale = this.fitScale * next;
    this.view = {
      ...this.view, zoom: next,
      centerX: (paperX + (this.box.clientWidth / 2 - at.x) / scale) / this.paper.width,
      centerY: (paperY + (this.box.clientHeight / 2 - at.y) / scale) / this.paper.height,
    };
  }

  private move(dx: number, dy: number): void {
    this.view = { ...this.view, centerX: this.view.centerX - dx / (this.paper.width * this.scale), centerY: this.view.centerY - dy / (this.paper.height * this.scale) };
  }

  private update(): void {
    this.settle();
    this.place();
    this.changed();
    this.sharpenSoon();
  }

  private animate(change: () => void): void {
    cancelAnimationFrame(this.animation);
    const from = this.view;
    change();
    this.settle();
    const to = this.view;
    if (this.calm.matches) { this.update(); return; }
    const start = performance.now();
    const step = (now: number) => {
      const t = clamp((now - start) / 180, 0, 1);
      const k = 1 - (1 - t) ** 3;
      // Zoom grows by ratio, so the movement looks even from start to end.
      const zoom = from.zoom * (to.zoom / from.zoom) ** k;
      const w = to.zoom === from.zoom ? k : (1 / from.zoom - 1 / zoom) / (1 / from.zoom - 1 / to.zoom);
      this.view = { ...to, zoom, centerX: from.centerX + (to.centerX - from.centerX) * w, centerY: from.centerY + (to.centerY - from.centerY) * w };
      if (t < 1) { this.place(); this.animation = requestAnimationFrame(step); } else { this.view = to; this.update(); }
    };
    this.animation = requestAnimationFrame(step);
  }

  zoomBy(factor: number): void { this.animate(() => this.zoomAround({ x: this.box.clientWidth / 2, y: this.box.clientHeight / 2 }, this.view.zoom * factor)); }
  fit(): void { this.animate(() => { this.view = { ...this.view, zoom: 1, centerX: 0.5, centerY: 0.5 }; }); }
  pan(dx: number, dy: number): void { this.animate(() => this.move(dx, dy)); }

  // --- Sharpness

  private sharpenSoon(): void { clearTimeout(this.timer); this.timer = setTimeout(() => void this.sharpen(), 140); }

  private async sharpen(): Promise<void> {
    if (this.closed || !this.page || this.pointers.size > 0) return;
    this.detailTask?.cancel();
    let ratio = Math.min(window.devicePixelRatio || 1, 2.5);
    if (this.scale * ratio <= this.baseScale * 1.05) { this.dropDetail(); return; }

    const [width, height] = [this.box.clientWidth, this.box.clientHeight];
    const { x, y } = this.corner();
    // A little beyond the edges, so a short push doesn't show a blurred rim.
    const spare = Math.min(width, height) * 0.2;
    const left = clamp((-x - spare) / this.scale, 0, this.paper.width);
    const top = clamp((-y - spare) / this.scale, 0, this.paper.height);
    const right = clamp((-x + width + spare) / this.scale, 0, this.paper.width);
    const bottom = clamp((-y + height + spare) / this.scale, 0, this.paper.height);
    if (right - left <= 0 || bottom - top <= 0) return;
    const pixels = (right - left) * (bottom - top) * (this.scale * ratio) ** 2;
    if (pixels > DETAIL_PIXELS) ratio *= Math.sqrt(DETAIL_PIXELS / pixels);

    const scale = this.scale * ratio;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round((right - left) * scale));
    canvas.height = Math.max(1, Math.round((bottom - top) * scale));
    const viewport = this.page.getViewport({ scale, rotation: (this.page.rotate + this.view.rotation) % 360, offsetX: -left * scale, offsetY: -top * scale });
    const turn = this.turn;
    this.onBusy?.(true);
    const task = this.page.render({ canvas, viewport, annotationMode: 1 });
    this.detailTask = task;
    try { await task.promise; } catch { release(canvas); return; }
    if (this.closed || turn !== this.turn || this.detailTask !== task) { release(canvas); return; }
    this.dropDetail();
    canvas.className = 'sheet-layer ready';
    canvas.setAttribute('aria-hidden', 'true');
    this.detail = canvas;
    this.detailAt = { x: left, y: top, scale };
    this.box.append(canvas);
    this.place();
    this.onBusy?.(false);
  }

  private dropDetail(): void { if (this.detail) release(this.detail); this.detail = null; this.onBusy?.(false); }

  // --- Fingers, mouse, keys

  private listen(): void {
    const { box } = this;
    const on = <K extends keyof HTMLElementEventMap>(type: K, handler: (event: HTMLElementEventMap[K]) => void, options?: AddEventListenerOptions) => {
      box.addEventListener(type, handler, options);
      this.stops.push(() => box.removeEventListener(type, handler, options));
    };
    const spot = (event: MouseEvent): Spot => { const r = box.getBoundingClientRect(); return { x: event.clientX - r.left, y: event.clientY - r.top }; };

    on('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button > 1) return;
      cancelAnimationFrame(this.animation);
      try { box.setPointerCapture(event.pointerId); } catch { /* the pointer already left */ }
      this.pointers.set(event.pointerId, spot(event));
      this.travelled = this.pointers.size > 1 ? Infinity : 0;
    });
    on('pointermove', (event) => {
      const before = this.pointers.get(event.pointerId);
      if (!before) return;
      const now = spot(event);
      const others = [...this.pointers].filter(([id]) => id !== event.pointerId).map(([, p]) => p);
      this.pointers.set(event.pointerId, now);
      this.travelled += Math.hypot(now.x - before.x, now.y - before.y);
      if (others.length === 0) this.move(now.x - before.x, now.y - before.y);
      else {
        const other = others[0];
        const middle = (p: Spot) => ({ x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 });
        const [m0, m1] = [middle(before), middle(now)];
        const [d0, d1] = [Math.hypot(before.x - other.x, before.y - other.y), Math.hypot(now.x - other.x, now.y - other.y)];
        this.move(m1.x - m0.x, m1.y - m0.y);
        if (d0 > 8) this.zoomAround(m1, this.view.zoom * (d1 / d0));
      }
      this.update();
    });
    const release = (event: PointerEvent) => {
      if (!this.pointers.delete(event.pointerId) || this.pointers.size > 0) return;
      this.sharpenSoon();
      if (event.type === 'pointercancel' || this.travelled > 12) { this.lastTap = null; return; }
      const at = spot(event);
      const now = performance.now();
      if (this.lastTap && now - this.lastTap.time < 350 && Math.hypot(at.x - this.lastTap.x, at.y - this.lastTap.y) < 36) {
        this.lastTap = null;
        if (this.view.zoom < 2.2) this.animate(() => this.zoomAround(at, 3.2)); else this.fit();
      } else this.lastTap = { ...at, time: now };
    };
    on('pointerup', release);
    on('pointercancel', release);

    on('wheel', (event) => {
      event.preventDefault();
      const lines = event.deltaMode === 1 ? 18 : 1;
      const [dx, dy] = [event.deltaX * lines, event.deltaY * lines];
      // A wheel clicks in large whole steps; a trackpad slides. The first zooms, the second moves the paper.
      const wheel = event.deltaMode === 1 || (dx === 0 && Math.abs(dy) >= 50 && Number.isInteger(event.deltaY));
      if (event.ctrlKey || event.metaKey || wheel) this.zoomAround(spot(event), this.view.zoom * Math.exp(-dy * (event.ctrlKey && !wheel ? 0.01 : 0.0018)));
      else this.move(-dx, -dy);
      this.update();
    }, { passive: false });

    on('keydown', (event) => {
      const step = 90;
      const act: Record<string, () => void> = {
        ArrowLeft: () => this.pan(step, 0), ArrowRight: () => this.pan(-step, 0), ArrowUp: () => this.pan(0, step), ArrowDown: () => this.pan(0, -step),
        '+': () => this.zoomBy(1.4), '=': () => this.zoomBy(1.4), '-': () => this.zoomBy(1 / 1.4), '0': () => this.fit(),
        PageDown: () => this.goTo(this.view.page + 1), PageUp: () => this.goTo(this.view.page - 1),
      };
      const run = event.ctrlKey || event.metaKey || event.altKey ? undefined : act[event.key];
      if (run) { event.preventDefault(); run(); }
    });
  }

  dispose(): void {
    this.closed = true;
    this.turn++;
    clearTimeout(this.timer);
    cancelAnimationFrame(this.animation);
    this.baseTask?.cancel();
    this.detailTask?.cancel();
    for (const stop of this.stops) stop();
    this.dropDetail();
    release(this.base);
    this.onChange = this.onBusy = this.onFailure = null;
  }
}

/** Safari keeps the memory of a canvas until it is given a size of zero. */
function release(canvas: HTMLCanvasElement): void { canvas.remove(); canvas.width = canvas.height = 0; }
