import { Directive, TemplateRef, inject } from '@angular/core';
import {
  VirtualCheckboxCellContext,
  VirtualCheckboxHeaderContext,
} from '../models/virtual-scroll.models';

/**
 * Custom select-all checkbox in the checkbox column header
 * (ngx-datatable `headerCheckboxable` + header template).
 * Only rendered for {@link SelectionType.multi}.
 *
 * ```html
 * <ng-template gnxVirtualCheckboxHeader
 *   let-allRowsSelected="allRowsSelected"
 *   let-indeterminate="indeterminate"
 *   let-selectFn="selectFn">
 *   <my-checkbox [checked]="allRowsSelected" [indeterminate]="indeterminate"
 *     (click)="selectFn(!allRowsSelected)" />
 * </ng-template>
 * ```
 */
@Directive({
  selector: 'ng-template[gnxVirtualCheckboxHeader]',
})
export class VirtualCheckboxHeaderDef {
  readonly templateRef = inject(TemplateRef<VirtualCheckboxHeaderContext>);
}

/**
 * Custom row checkbox in the checkbox column
 * (ngx-datatable `checkboxable` + cell template).
 *
 * Clicks inside the template do not trigger row-click selection, so call
 * `onCheckboxChangeFn` from your control.
 *
 * ```html
 * <ng-template gnxVirtualCheckboxCell
 *   let-isSelected="isSelected"
 *   let-onCheckboxChangeFn="onCheckboxChangeFn">
 *   <my-checkbox [checked]="isSelected" (click)="onCheckboxChangeFn($event)" />
 * </ng-template>
 * ```
 */
@Directive({
  selector: 'ng-template[gnxVirtualCheckboxCell]',
})
export class VirtualCheckboxCellDef<T = unknown> {
  readonly templateRef = inject(TemplateRef<VirtualCheckboxCellContext<T>>);
}
