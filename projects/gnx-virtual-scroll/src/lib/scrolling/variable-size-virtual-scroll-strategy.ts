import { Injectable } from '@angular/core';
import {
  CdkVirtualScrollViewport,
  VirtualScrollStrategy,
} from '@angular/cdk/scrolling';
import { Subject, distinctUntilChanged } from 'rxjs';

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

  private viewport: CdkVirtualScrollViewport | null = null;
  /** offsets[i] = top of item i; offsets[count] = total content height */
  private offsets = new Float64Array(1);
  private minBufferPx = 0;
  private maxBufferPx = 0;

  attach(viewport: CdkVirtualScrollViewport): void {
    this.viewport = viewport;
    this.updateRenderedRange(true);
  }

  detach(): void {
    this.indexChange.complete();
    this.viewport = null;
  }

  setBuffer(minBufferPx: number, maxBufferPx: number): void {
    this.minBufferPx = Math.max(0, minBufferPx);
    this.maxBufferPx = Math.max(this.minBufferPx, maxBufferPx);
    this.updateRenderedRange(false);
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
    if (anchor && anchor.index < sizes.length) {
      const target = this.offsets[anchor.index] + anchor.delta;
      if (Math.abs(target - viewport.measureScrollOffset()) >= 1) {
        viewport.scrollToOffset(target);
      }
    }
    this.updateRenderedRange(true);
  }

  totalSize(): number {
    return this.offsets[this.offsets.length - 1];
  }

  offsetOf(index: number): number {
    const count = this.offsets.length - 1;
    return this.offsets[Math.max(0, Math.min(count, index))];
  }

  onContentScrolled(): void {
    this.updateRenderedRange(false);
  }

  onDataLengthChanged(): void {
    this.updateRenderedRange(false);
  }

  onContentRendered(): void {}

  onRenderedOffsetChanged(): void {}

  scrollToIndex(index: number, behavior: ScrollBehavior): void {
    this.viewport?.scrollToOffset(this.offsetOf(index), behavior);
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

  private updateRenderedRange(force: boolean): void {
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

    const bufferBefore = scroll - this.offsets[start];
    const bufferAfter = this.offsets[end] - (scroll + viewportSize);
    const needsRange =
      force ||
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
      viewport.setRenderedContentOffset(Math.round(this.offsets[nextStart]));
    }

    this.indexChange.next(this.indexAt(scroll, count));
  }
}
