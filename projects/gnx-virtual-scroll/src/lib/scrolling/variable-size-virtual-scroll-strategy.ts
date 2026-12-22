import { Injectable } from '@angular/core';
import {
  CdkVirtualScrollViewport,
  VirtualScrollStrategy,
} from '@angular/cdk/scrolling';
import { Subject, distinctUntilChanged } from 'rxjs';

/** How long a settling {@link VariableSizeVirtualScrollStrategy.scrollToIndex} stays active. */
const SETTLE_TIMEOUT_MS = 1500;
const SMOOTH_MIN_MS = 250;
const SMOOTH_MAX_MS = 700;

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

interface SmoothScroll {
  from: number;
  startedAt: number;
  duration: number;
  frame: number;
  /** Scroll offset after the last animation step */
  written: number;
}

interface ScrollSettle {
  index: number;
  /** Offset the (possibly smooth) scroll is heading to */
  target: number;
  arrived: boolean;
  /** Scroll offset after our last write; any other offset means the user scrolled */
  expected: number;
  expires: number;
}

type RangeUpdate = 'reset' | 'scroll' | 'sizes';

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/**
 * CDK virtual scroll strategy for items with known, per-index heights.
 *
 * Heights are pushed in via {@link setItemSizes}; offsets are kept as a prefix
 * sum so lookups by scroll position are O(log n). When heights above the
 * first visible item change, scroll position is corrected so the visible
 * content stays put.
 */
@Injectable()
export class VariableSizeVirtualScrollStrategy implements VirtualScrollStrategy {
  private readonly indexChange = new Subject<number>();
  readonly scrolledIndexChange = this.indexChange.pipe(distinctUntilChanged());

  /**
   * Items are measured after they render, so an unmeasured item's DOM height
   * can differ from its size. When the range grows upward, the content is
   * positioned from its end so those items grow away from the visible ones.
   */
  autoSize = false;

  private viewport: CdkVirtualScrollViewport | null = null;
  /** offsets[i] = top of item i; offsets[count] = total content height */
  private offsets = new Float64Array(1);
  private minBufferPx = 0;
  private maxBufferPx = 0;
  private settle: ScrollSettle | null = null;
  private smooth: SmoothScroll | null = null;
  private contentWrapper: HTMLElement | null = null;
  private spacer: HTMLElement | null = null;

  attach(viewport: CdkVirtualScrollViewport): void {
    this.viewport = viewport;
    this.contentWrapper = null;
    this.spacer = null;
    this.updateRenderedRange('reset');
  }

  detach(): void {
    this.indexChange.complete();
    this.cancelSmoothScroll();
    this.viewport = null;
    this.settle = null;
  }

  setBuffer(minBufferPx: number, maxBufferPx: number): void {
    this.minBufferPx = Math.max(0, minBufferPx);
    this.maxBufferPx = Math.max(this.minBufferPx, maxBufferPx);
    this.updateRenderedRange('scroll');
  }

  setItemSizes(sizes: ArrayLike<number>): void {
    const anchor = this.captureAnchor();

    const next = new Float64Array(sizes.length + 1);
    for (let i = 0; i < sizes.length; i++) {
      next[i + 1] = next[i] + Math.max(0, sizes[i] || 0);
    }
    this.offsets = next;

    const viewport = this.viewport;
    if (!viewport) {
      return;
    }
    viewport.setTotalContentSize(this.totalSize());

    // CDK applies the spacer height and content transform in a later change
    // detection pass. Write them now so they land in the same frame as the
    // scroll correction below and the new offset is not clamped.
    this.writeSpacerSize();
    this.writeCurrentContentOffset(viewport);

    const target = this.correctionTarget(anchor, sizes.length);
    if (target !== null) {
      viewport.scrollToOffset(target);
    }
    this.updateRenderedRange('sizes');
  }

  totalSize(): number {
    return this.offsets[this.offsets.length - 1];
  }

  offsetOf(index: number): number {
    const count = this.offsets.length - 1;
    return this.offsets[Math.max(0, Math.min(count, index))];
  }

  onContentScrolled(): void {
    this.trackSettle();
    this.updateRenderedRange('scroll');
  }

  onDataLengthChanged(): void {
    this.updateRenderedRange('scroll');
  }

  onContentRendered(): void {}

  onRenderedOffsetChanged(): void {}

  /**
   * Scroll so item `index` is at the top.
   *
   * With `settle`, the index is re-scrolled once after the next size update
   * (e.g. once freshly rendered items are measured) if its offset moved. A
   * smooth settling scroll is animated here rather than by the browser so it
   * can follow the index's offset while the items it passes are measured.
   */
  scrollToIndex(index: number, behavior: ScrollBehavior, settle = false): void {
    const viewport = this.viewport;
    if (!viewport) {
      return;
    }
    this.cancelSmoothScroll();
    const target = this.offsetOf(index);
    const animate = settle && behavior === 'smooth' && typeof requestAnimationFrame !== 'undefined';
    if (animate) {
      this.startSmoothScroll(viewport, index, target);
    } else {
      viewport.scrollToOffset(target, behavior);
    }
    const arrived = behavior !== 'smooth';
    this.settle = settle
      ? {
          index,
          target,
          arrived,
          expected: arrived ? viewport.measureScrollOffset() : target,
          expires: now() + SETTLE_TIMEOUT_MS,
        }
      : null;
  }

  private itemCount(): number {
    const viewport = this.viewport;
    const known = this.offsets.length - 1;
    return viewport ? Math.min(known, viewport.getDataLength()) : known;
  }

  /** Index of the item containing `px` (clamped to the data range). */
  private indexAt(px: number, count: number): number {
    if (count <= 0) {
      return 0;
    }
    let lo = 0;
    let hi = count - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >>> 1;
      if (this.offsets[mid] <= px) {
        lo = mid;
      } else {
        hi = mid - 1;
      }
    }
    return lo;
  }

  private captureAnchor(): { index: number; delta: number } | null {
    const viewport = this.viewport;
    if (!viewport) {
      return null;
    }
    const scroll = viewport.measureScrollOffset();
    if (scroll <= 0) {
      return null;
    }
    const index = this.indexAt(scroll, this.itemCount());
    return { index, delta: scroll - this.offsets[index] };
  }

  /** Scroll offset that keeps the visible content in place, or null when no write is needed. */
  private correctionTarget(
    anchor: { index: number; delta: number } | null,
    count: number,
  ): number | null {
    const viewport = this.viewport;
    if (!viewport) {
      return null;
    }
    let target: number | null = null;
    const settle = this.activeSettle();
    if (settle) {
      // An instant correction would cancel a smooth scroll still in flight
      if (!settle.arrived) {
        return null;
      }
      target = this.offsetOf(settle.index);
      this.settle = null;
    } else if (anchor && anchor.index < count) {
      target = this.offsets[anchor.index] + anchor.delta;
    }
    if (target === null || Math.abs(target - viewport.measureScrollOffset()) < 1) {
      return null;
    }
    return target;
  }

  private startSmoothScroll(viewport: CdkVirtualScrollViewport, index: number, target: number): void {
    const from = viewport.measureScrollOffset();
    const smooth: SmoothScroll = {
      from,
      startedAt: now(),
      duration: Math.min(SMOOTH_MAX_MS, Math.max(SMOOTH_MIN_MS, Math.abs(target - from) / 8)),
      frame: 0,
      written: from,
    };
    const step = () => {
      const vp = this.viewport;
      if (!vp || this.smooth !== smooth) {
        return;
      }
      // Any offset we did not write means the user took over
      if (Math.abs(vp.measureScrollOffset() - smooth.written) >= 1) {
        this.smooth = null;
        this.settle = null;
        return;
      }
      const t = Math.min(1, (now() - smooth.startedAt) / smooth.duration);
      const to = this.offsetOf(index);
      vp.scrollToOffset(smooth.from + (to - smooth.from) * easeInOutCubic(t));
      smooth.written = vp.measureScrollOffset();
      if (this.settle?.index === index) {
        this.settle.target = to;
        this.settle.expires = now() + SETTLE_TIMEOUT_MS;
      }
      if (t < 1) {
        smooth.frame = requestAnimationFrame(step);
      } else {
        this.smooth = null;
      }
    };
    this.smooth = smooth;
    smooth.frame = requestAnimationFrame(step);
  }

  private cancelSmoothScroll(): void {
    if (this.smooth) {
      cancelAnimationFrame(this.smooth.frame);
      this.smooth = null;
    }
  }

  private activeSettle(): ScrollSettle | null {
    if (this.settle && now() > this.settle.expires) {
      this.settle = null;
    }
    return this.settle;
  }

  private trackSettle(): void {
    const settle = this.activeSettle();
    const viewport = this.viewport;
    if (!settle || !viewport) {
      return;
    }
    const scroll = viewport.measureScrollOffset();
    if (settle.arrived) {
      if (Math.abs(scroll - settle.expected) >= 1) {
        this.settle = null;
      }
      return;
    }
    const max = Math.max(0, this.totalSize() - viewport.getViewportSize());
    if (Math.abs(scroll - Math.min(settle.target, max)) >= 1) {
      return;
    }
    settle.arrived = true;
    const exact = this.offsetOf(settle.index);
    if (Math.abs(exact - scroll) >= 1) {
      viewport.scrollToOffset(exact);
    }
    settle.expected = viewport.measureScrollOffset();
  }

  private updateRenderedRange(mode: RangeUpdate): void {
    const viewport = this.viewport;
    if (!viewport) {
      return;
    }
    viewport.setTotalContentSize(this.totalSize());

    const count = this.itemCount();
    if (count === 0) {
      viewport.setRenderedRange({ start: 0, end: 0 });
      viewport.setRenderedContentOffset(0);
      this.indexChange.next(0);
      return;
    }

    const scroll = viewport.measureScrollOffset();
    const viewportSize = viewport.getViewportSize();
    const range = viewport.getRenderedRange();
    const start = Math.min(range.start, count);
    const end = Math.min(range.end, count);
    // CDK is about to re-base a content offset that was set from the range end
    const rewritePending = viewport.getOffsetToRenderedContentStart() === null;

    const bufferBefore = scroll - this.offsets[start];
    const bufferAfter = this.offsets[end] - (scroll + viewportSize);
    const needsRange =
      mode === 'reset' ||
      end <= start ||
      range.end > count ||
      (bufferBefore < this.minBufferPx && start > 0) ||
      (bufferAfter < this.minBufferPx && end < count);

    if (needsRange) {
      const nextStart = this.indexAt(scroll - this.maxBufferPx, count);
      const nextEnd = Math.min(
        count,
        this.indexAt(scroll + viewportSize + this.maxBufferPx, count) + 1,
      );
      viewport.setRenderedRange({ start: nextStart, end: nextEnd });
      const fromEnd =
        rewritePending ||
        (this.autoSize && mode === 'scroll' && nextStart < start && nextEnd <= end);
      if (fromEnd) {
        viewport.setRenderedContentOffset(this.contentOffset(nextEnd), 'to-end');
      } else {
        viewport.setRenderedContentOffset(this.contentOffset(nextStart));
      }
    } else if (mode === 'sizes') {
      // Same range, new offsets: re-position it
      if (rewritePending) {
        viewport.setRenderedContentOffset(this.contentOffset(end), 'to-end');
      } else {
        viewport.setRenderedContentOffset(this.contentOffset(start));
      }
    }

    this.indexChange.next(this.indexAt(scroll, count));
  }

  private writeSpacerSize(): void {
    const spacer = this.spacer ?? (this.spacer = this.findChild('cdk-virtual-scroll-spacer'));
    if (spacer) {
      spacer.style.height = `${this.totalSize()}px`;
    }
  }

  /** Re-position the items currently in the DOM for the new offsets. */
  private writeCurrentContentOffset(viewport: CdkVirtualScrollViewport): void {
    if (viewport.getOffsetToRenderedContentStart() === null) {
      return;
    }
    const wrapper =
      this.contentWrapper ??
      (this.contentWrapper = this.findChild('cdk-virtual-scroll-content-wrapper'));
    if (!wrapper) {
      return;
    }
    const start = Math.min(viewport.getRenderedRange().start, this.offsets.length - 1);
    wrapper.style.transform = `translateY(${this.contentOffset(start)}px)`;
  }

  /** Measured sizes are fractional; rounding their offsets would misplace recycled rows. */
  private contentOffset(index: number): number {
    const px = this.offsets[index];
    return this.autoSize ? px : Math.round(px);
  }

  private findChild(className: string): HTMLElement | null {
    const host = this.viewport?.elementRef.nativeElement as HTMLElement | undefined;
    return host?.querySelector<HTMLElement>(`:scope > .${className}`) ?? null;
  }
}
