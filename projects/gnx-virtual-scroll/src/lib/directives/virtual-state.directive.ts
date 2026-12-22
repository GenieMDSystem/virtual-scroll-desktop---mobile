import { Directive, TemplateRef, inject } from '@angular/core';
import { VirtualDataSource } from '../data-source/virtual-data-source';
import { VirtualStateContext } from '../models/virtual-scroll.models';

/**
 * Custom loading state, shown while there are no rows yet and a fetch is
 * pending. Works in the desktop table (below the header) and the mobile list.
 *
 * ```html
 * <ng-template gnxVirtualLoading>
 *   <my-spinner label="Fetching patients…" />
 * </ng-template>
 * ```
 */
@Directive({
  selector: 'ng-template[gnxVirtualLoading]',
})
export class VirtualLoadingDef {
  readonly templateRef = inject(TemplateRef<VirtualStateContext>);
}

/**
 * Custom no-data state, shown when there is nothing to display: no matches
 * for the filter, an empty dataset, or a failed load (`error` is set).
 *
 * ```html
 * <ng-template gnxVirtualNoData let-filter="filter" let-error="error"
 *   let-reload="reload" let-clearFilter="clearFilter">
 *   @if (error) {
 *     <p>{{ error }}</p> <button (click)="reload()">Retry</button>
 *   } @else if (filter) {
 *     <p>No results for “{{ filter }}”</p> <button (click)="clearFilter()">Clear</button>
 *   } @else {
 *     <p>No records yet</p>
 *   }
 * </ng-template>
 * ```
 */
@Directive({
  selector: 'ng-template[gnxVirtualNoData]',
})
export class VirtualNoDataDef {
  readonly templateRef = inject(TemplateRef<VirtualStateContext>);
}

export function buildStateContext<T>(
  source: VirtualDataSource<T>,
  state: VirtualStateContext['state'],
): VirtualStateContext {
  return {
    $implicit: state,
    state,
    filter: source.filter(),
    error: source.error(),
    reload: () => source.reload(),
    clearFilter: () => source.setFilter(''),
  };
}
