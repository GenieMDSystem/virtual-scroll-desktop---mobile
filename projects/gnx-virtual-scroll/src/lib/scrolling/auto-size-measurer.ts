import { NgZone, signal } from '@angular/core';
import { RowId, VirtualItemSizeFn } from '../models/virtual-scroll.models';
import { resolveItemSizes } from './variable-size-virtual-scroll.directive';

export interface AutoSizeMeasurerOptions {
  /** Observer and frame callbacks run outside this zone; size updates run inside it. */
  zone?: NgZone | null;
  /**
   * Turn an element's measured border-box height into its item size, e.g. to
   * add row borders when a cell wrapper is measured instead of the row.
   * Runs inside the observer callback, so layout reads are cheap.
   */
  adjust?: (element: Element, px: number) => number;
  /** Defaults to `new ResizeObserver(callback)`. */
  createObserver?: (callback: ResizeObserverCallback) => ResizeObserver;
  /** Defaults to `requestAnimationFrame`. */
  requestFrame?: (callback: () => void) => number;
  /** Defaults to `cancelAnimationFrame`. */
  cancelFrame?: (handle: number) => void;
}

interface SlotBinding {
  key: RowId;
  part: string;
}

interface Measurement extends SlotBinding {
  px: number;
}

function defaultRequestFrame(callback: () => void): number {
  return typeof requestAnimationFrame === 'function'
    ? requestAnimationFrame(callback)
    : (setTimeout(callback, 16) as unknown as number);
}

function defaultCancelFrame(handle: number): void {
  if (typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(handle);
  } else {
    clearTimeout(handle);
  }
}

function defaultCreateObserver(callback: ResizeObserverCallback): ResizeObserver | null {
  return typeof ResizeObserver === 'function' ? new ResizeObserver(callback) : null;
}

function firstBoxSize(box: unknown): ResizeObserverSize | undefined {
  // Older Firefox reports a single object instead of an array
  return (Array.isArray(box) ? box[0] : box) as ResizeObserverSize | undefined;
}

function blockSize(entry: ResizeObserverEntry): number {
  const size = firstBoxSize(entry.borderBoxSize);
  return size?.blockSize ?? entry.target.getBoundingClientRect().height;
}

function inlineSize(entry: ResizeObserverEntry): number {
  const size = firstBoxSize(entry.contentBoxSize);
  return size?.inlineSize ?? entry.contentRect.width;
}

/**
 * Per-item heights for {@link resolveItemSizes}-style lists whose items take
 * their rendered height.
 *
 * Rendered items are observed with one shared `ResizeObserver`. Changes seen
 * in one frame are applied together on the next animation frame, bumping
 * {@link version} at most once per frame. Sizes are cached by row key, so they
 * survive scrolling and view recycling. A key can be measured through several
 * elements (`part`s, e.g. the cells of a table row); its size is the tallest.
 */
export class AutoSizeMeasurer {
  private readonly _version = signal(0);
  /** Bumped when cached sizes change; read it to recompute item sizes. */
  readonly version = this._version.asReadonly();

  private readonly zone: NgZone | null;
  private readonly adjust: AutoSizeMeasurerOptions['adjust'];
  private readonly createObserver: (callback: ResizeObserverCallback) => ResizeObserver | null;
  private readonly requestFrame: (callback: () => void) => number;
  private readonly cancelFrame: (handle: number) => void;

  private readonly sizes = new Map<RowId, number>();
  private readonly parts = new Map<RowId, Map<string, number>>();
  private readonly bindings = new WeakMap<Element, SlotBinding>();
  private readonly observed = new Set<Element>();
  /** Width-watched element → last content width (-1 until first seen) */
  private readonly widths = new Map<Element, number>();
  private pending: Measurement[] = [];
  private readonly clearKeys = new Set<RowId>();
  private clearAll = false;
  /** Frames to wait before flushing, so re-observed items report first */
  private holdFrames = 0;
  private observer: ResizeObserver | null = null;
  private frame: number | null = null;
  private destroyed = false;

  constructor(options: AutoSizeMeasurerOptions = {}) {
    this.zone = options.zone ?? null;
    this.adjust = options.adjust;
    this.createObserver = options.createObserver ?? defaultCreateObserver;
    this.requestFrame = options.requestFrame ?? defaultRequestFrame;
    this.cancelFrame = options.cancelFrame ?? defaultCancelFrame;
  }

  /** Number of rows with a measured size. */
  get count(): number {
    return this.sizes.size;
  }

  /** Measured size for `key`, or undefined when it has not been measured. */
  get(key: RowId): number | undefined {
    return this.sizes.get(key);
  }

  /**
   * Measure `element` as (part of) row `key`. Call again when a recycled
   * element starts showing another row; it is re-observed so the new row gets
   * a fresh measurement even if its height is unchanged.
   */
  observe(element: Element, key: RowId, part = ''): void {
    const previous = this.bindings.get(element);
    if (previous && previous.key === key && previous.part === part) {
      return;
    }
    this.bindings.set(element, { key, part });
    this.observed.add(element);
    const observer = this.ensureObserver();
    if (observer) {
      if (previous) {
        observer.unobserve(element);
      }
      observer.observe(element);
    }
  }

  /** Stop measuring `element`. Sizes already cached for its row are kept. */
  unobserve(element: Element): void {
    if (!this.bindings.has(element)) {
      return;
    }
    this.bindings.delete(element);
    this.observed.delete(element);
    this.observer?.unobserve(element);
  }

  /** Clear every row size when `element`'s content width changes (rewrapping). */
  watchWidth(element: Element): void {
    if (this.widths.has(element)) {
      return;
    }
    this.widths.set(element, -1);
    this.ensureObserver()?.observe(element);
  }

  unwatchWidth(element: Element): void {
    if (this.widths.delete(element)) {
      this.observer?.unobserve(element);
    }
  }

  /** Forget every measured size; rendered rows are measured again. */
  invalidateAll(): void {
    this.clearAll = true;
    this.clearKeys.clear();
    this.pending = [];
    this.remeasure(() => true);
  }

  /** Forget the measured size of one row; it is measured again if rendered. */
  invalidate(key: RowId): void {
    if (this.clearAll) {
      return;
    }
    this.clearKeys.add(key);
    this.pending = this.pending.filter((m) => m.key !== key);
    this.remeasure((binding) => binding.key === key);
  }

  destroy(): void {
    this.destroyed = true;
    this.observer?.disconnect();
    this.observer = null;
    if (this.frame !== null) {
      this.cancelFrame(this.frame);
      this.frame = null;
    }
    this.observed.clear();
    this.widths.clear();
    this.pending = [];
  }

  private remeasure(match: (binding: SlotBinding) => boolean): void {
    const observer = this.observer;
    if (observer) {
      for (const element of this.observed) {
        const binding = this.bindings.get(element);
        if (binding && match(binding)) {
          observer.unobserve(element);
          observer.observe(element);
        }
      }
    }
    // Wait one extra frame so the re-observed rows land in the same update
    this.holdFrames = 1;
    this.scheduleFlush();
  }

  private ensureObserver(): ResizeObserver | null {
    if (this.destroyed) {
      return null;
    }
    if (!this.observer) {
      this.observer = this.outside(() =>
        this.createObserver((entries) => this.onResize(entries)),
      );
    }
    return this.observer;
  }

  private onResize(entries: readonly ResizeObserverEntry[]): void {
    if (this.destroyed) {
      return;
    }
    let measured = false;
    for (const entry of entries) {
      const element = entry.target;
      if (this.widths.has(element)) {
        this.onWidth(element, entry);
        continue;
      }
      const binding = this.bindings.get(element);
      if (!binding) {
        continue;
      }
      const raw = blockSize(entry);
      // Detached / cached views report 0
      if (!(raw > 0)) {
        continue;
      }
      // Whole-pixel rounding drifts ~0.5px per row once rows are recycled; snap to Blink's
      // 1/64px layout unit instead so offsets match the DOM while float noise is still dropped.
      const px = Math.round((this.adjust ? this.adjust(element, raw) : raw) * 64) / 64;
      this.pending.push({ key: binding.key, part: binding.part, px });
      measured = true;
    }
    if (measured) {
      this.scheduleFlush();
    }
  }

  private onWidth(element: Element, entry: ResizeObserverEntry): void {
    const width = Math.round(inlineSize(entry));
    if (width <= 0) {
      return;
    }
    const previous = this.widths.get(element) ?? -1;
    this.widths.set(element, width);
    if (previous >= 0 && Math.abs(width - previous) >= 1) {
      this.invalidateAll();
    }
  }

  private scheduleFlush(): void {
    if (this.frame !== null || this.destroyed) {
      return;
    }
    this.frame = this.outside(() => this.requestFrame(() => this.flush()));
  }

  private flush(): void {
    this.frame = null;
    if (this.holdFrames > 0) {
      this.holdFrames--;
      this.scheduleFlush();
      return;
    }

    let changed = false;
    if (this.clearAll) {
      this.clearAll = false;
      changed = this.sizes.size > 0;
      this.sizes.clear();
      this.parts.clear();
    }
    for (const key of this.clearKeys) {
      changed = this.sizes.delete(key) || changed;
      this.parts.delete(key);
    }
    this.clearKeys.clear();

    const pending = this.pending;
    this.pending = [];
    for (const { key, part, px } of pending) {
      let parts = this.parts.get(key);
      if (!parts) {
        parts = new Map();
        this.parts.set(key, parts);
      }
      parts.set(part, px);
      let size = 0;
      for (const value of parts.values()) {
        size = Math.max(size, value);
      }
      const previous = this.sizes.get(key);
      if (previous === undefined || Math.abs(previous - size) >= 1) {
        this.sizes.set(key, size);
        changed = true;
      }
    }

    if (changed) {
      this.inside(() => this._version.update((v) => v + 1));
    }
  }

  private outside<R>(fn: () => R): R {
    return this.zone ? this.zone.runOutsideAngular(fn) : fn();
  }

  private inside(fn: () => void): void {
    if (this.zone) {
      this.zone.run(fn);
    } else {
      fn();
    }
  }
}

/**
 * Item sizes where measured rows use their cached size and everything else
 * (unmeasured rows, loading placeholders) uses the estimate.
 */
export function resolveMeasuredSizes<T>(
  items: readonly (T | null | undefined)[],
  estimate: number | VirtualItemSizeFn<T>,
  keyOf: (index: number, item: T) => RowId,
  measurer: Pick<AutoSizeMeasurer, 'get' | 'count'>,
): Float64Array {
  const sizes = resolveItemSizes(items, estimate);
  if (measurer.count === 0) {
    return sizes;
  }
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item == null) {
      continue;
    }
    const size = measurer.get(keyOf(i, item));
    if (size !== undefined) {
      sizes[i] = size;
    }
  }
  return sizes;
}
