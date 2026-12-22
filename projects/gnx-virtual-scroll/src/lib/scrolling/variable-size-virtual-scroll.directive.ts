import { Directive, effect, forwardRef, input, untracked } from '@angular/core';
import { VIRTUAL_SCROLL_STRATEGY } from '@angular/cdk/scrolling';
import { VirtualItemSizeFn } from '../models/virtual-scroll.models';
import { VariableSizeVirtualScrollStrategy } from './variable-size-virtual-scroll-strategy';

/** Resolve a fixed size or per-item size function into one height per item. */
export function resolveItemSizes<T>(
  items: readonly (T | null | undefined)[],
  size: number | VirtualItemSizeFn<T>,
): Float64Array {
  const sizes = new Float64Array(items.length);
  if (typeof size === 'number') {
    sizes.fill(size);
  } else {
    for (let i = 0; i < items.length; i++) {
      sizes[i] = size(items[i] ?? null, i);
    }
  }
  return sizes;
}

/** Sum of resolved item heights. */
export function totalItemSize(sizes: ArrayLike<number>): number {
  let total = 0;
  for (let i = 0; i < sizes.length; i++) {
    total += sizes[i];
  }
  return total;
}

/**
 * Variable-height counterpart of CDK's `[itemSize]`: one strategy per viewport,
 * fed with a height per item index.
 *
 * ```html
 * <cdk-virtual-scroll-viewport [gnxItemSizes]="sizes" [gnxMinBufferPx]="400" [gnxMaxBufferPx]="800">
 * ```
 */
@Directive({
  selector: 'cdk-virtual-scroll-viewport[gnxItemSizes]',
  providers: [
    {
      provide: VIRTUAL_SCROLL_STRATEGY,
      useFactory: (dir: VariableSizeVirtualScroll) => dir.scrollStrategy,
      deps: [forwardRef(() => VariableSizeVirtualScroll)],
    },
  ],
})
export class VariableSizeVirtualScroll {
  readonly itemSizes = input.required<ArrayLike<number>>({ alias: 'gnxItemSizes' });
  readonly minBufferPx = input(200, { alias: 'gnxMinBufferPx' });
  readonly maxBufferPx = input(400, { alias: 'gnxMaxBufferPx' });
  /**
   * Items take their rendered (auto) height and are measured afterwards, so
   * an unmeasured item can be taller or shorter than its size.
   */
  readonly autoSize = input(false, { alias: 'gnxAutoSize' });

  readonly scrollStrategy = new VariableSizeVirtualScrollStrategy();

  constructor() {
    effect(() => {
      this.scrollStrategy.autoSize = this.autoSize();
    });
    effect(() => {
      const sizes = this.itemSizes();
      const min = this.minBufferPx();
      const max = this.maxBufferPx();
      untracked(() => {
        this.scrollStrategy.setBuffer(min, max);
        this.scrollStrategy.setItemSizes(sizes);
      });
    });
  }
}
