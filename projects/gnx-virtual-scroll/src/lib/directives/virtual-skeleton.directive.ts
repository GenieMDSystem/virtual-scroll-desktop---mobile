import { Directive, TemplateRef, inject, input } from '@angular/core';
import { VirtualDataSource } from '../data-source/virtual-data-source';
import { VirtualSkeletonContext } from '../models/virtual-scroll.models';

/**
 * Custom skeleton for rows that are still loading: `skeletonCount` rows while
 * the first page loads, rows appended while the next page loads, and `null`
 * placeholders (offset strategy).
 *
 * Desktop table — one template per cell. Set `column` to target one column;
 * a template without `column` applies to every other column.
 *
 * ```html
 * <ng-template gnxVirtualSkeleton let-i let-col="column">
 *   <span class="bar" [style.width.%]="50 + (i % 4) * 10"></span>
 * </ng-template>
 * <ng-template gnxVirtualSkeleton column="status">
 *   <span class="pill-skeleton"></span>
 * </ng-template>
 * ```
 *
 * Mobile list — one template per card (`column` is ignored, context column is null).
 */
@Directive({
  selector: 'ng-template[gnxVirtualSkeleton]',
})
export class VirtualSkeletonDef<T = unknown> {
  /** Column key this skeleton is for (desktop). Omit for the default skeleton. */
  readonly column = input<string | undefined>(undefined);
  readonly templateRef = inject(TemplateRef<VirtualSkeletonContext<T>>);
}

/**
 * Rows handed to `cdkVirtualFor`: the displayed items plus `count` null
 * skeleton rows while the first page loads (unless `initial` is false) or
 * while the next infinite / cursor page is appended.
 */
export function withSkeletonRows<T>(
  items: (T | null)[],
  source: VirtualDataSource<T>,
  count: number,
  initial: boolean,
): (T | null)[] {
  if (count <= 0) {
    return items;
  }
  if (items.length === 0) {
    return initial && source.viewState() === 'loading'
      ? new Array<T | null>(count).fill(null)
      : items;
  }
  const appending =
    source.loading() &&
    source.hasMore() &&
    (source.strategy === 'infinite' || source.strategy === 'cursor');
  return appending
    ? items.concat(new Array<T | null>(count).fill(null))
    : items;
}
