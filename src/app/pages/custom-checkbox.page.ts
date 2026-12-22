import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  signal,
} from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ColumnMode,
  DesktopVirtualTableComponent,
  SelectionType,
  SortEvent,
  VirtualCellDef,
  VirtualCheckboxCellDef,
  VirtualCheckboxHeaderDef,
} from 'gnx-virtual-scroll';
import { PATIENT_COLUMNS } from '../demo/patient/patient.columns';
import { PatientMobileListComponent } from '../demo/patient/patient-mobile-list';
import { PatientVirtualDataSource } from '../demo/patient/patient.data-source';
import { Patient } from '../demo/patient/patient.model';
import { DemoControlsComponent } from '../features/demo-settings/demo-controls';
import { DemoSettings } from '../features/demo-settings/demo-settings';

type CheckboxStyle = 'round' | 'square' | 'switch' | 'native';

/**
 * ngx-datatable-style custom checkbox column via
 * `gnxVirtualCheckboxHeader` (selectFn) / `gnxVirtualCheckboxCell` (onCheckboxChangeFn).
 */
@Component({
  selector: 'app-custom-checkbox-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DemoControlsComponent,
    DesktopVirtualTableComponent,
    PatientMobileListComponent,
    VirtualCellDef,
    VirtualCheckboxCellDef,
    VirtualCheckboxHeaderDef,
    DatePipe,
    DecimalPipe,
  ],
  template: `
    <div class="page">
      <header class="page__header">
        <h2>Custom checkbox</h2>
        <p class="page__lead">
          Replace the checkbox column UI like ngx-datatable. Project
          <code>gnxVirtualCheckboxHeader</code> (<code>let-allRowsSelected</code>,
          <code>let-indeterminate</code>, <code>let-selectFn</code>) and
          <code>gnxVirtualCheckboxCell</code> (<code>let-isSelected</code>,
          <code>let-onCheckboxChangeFn</code>). Leave a template out to keep the native
          checkbox. Pass the click event to <code>onCheckboxChangeFn($event)</code> to keep
          Shift+click range select.
        </p>
      </header>

      <div class="page__toolbar">
        <app-demo-controls />

        <span class="page__label">Style</span>
        <div class="page__group" role="group" aria-label="Checkbox style">
          @for (s of styles; track s) {
            <button
              type="button"
              class="page__btn"
              [class.page__btn--active]="checkboxStyle() === s"
              (click)="checkboxStyle.set(s)"
            >
              {{ s }}
            </button>
          }
        </div>

        <span class="page__label">SelectionType</span>
        <div class="page__group" role="group" aria-label="Selection type">
          <button
            type="button"
            class="page__btn"
            [class.page__btn--active]="selectionType() === SelectionType.single"
            (click)="selectionType.set(SelectionType.single)"
          >
            Single
          </button>
          <button
            type="button"
            class="page__btn"
            [class.page__btn--active]="selectionType() === SelectionType.multi"
            (click)="selectionType.set(SelectionType.multi)"
          >
            Multi
          </button>
        </div>
      </div>

      <div class="page__body cbx-demo">
        @if (settings.isMobile()) {
          <app-patient-mobile-list
            title="Custom checkbox"
            [selectable]="true"
            [selectionType]="selectionType()"
          />
        } @else {
          <div class="cbx-demo__meta">
            <span class="page__meta">
              Selected {{ dataSource.selection.count() | number }}
              @if (selectionType() === SelectionType.multi) {
                · Shift+click a checkbox for a range
              }
            </span>
            <button
              type="button"
              class="page__btn"
              [disabled]="dataSource.selection.isEmpty()"
              (click)="dataSource.selection.clear()"
            >
              Clear selection
            </button>
          </div>

          <gnx-desktop-virtual-table
            class="cbx-demo__table"
            [dataSource]="dataSource.source"
            [columns]="columns"
            [columnMode]="ColumnMode.force"
            [selection]="dataSource.selection"
            [checkboxSelection]="true"
            [checkboxColumnWidth]="checkboxStyle() === 'switch' ? 60 : 48"
            [selectionType]="selectionType()"
            (sort)="onSort($event)"
            title="Custom checkbox column"
            ariaLabel="Patient table with custom checkboxes"
          >
            @if (checkboxStyle() !== 'native') {
              <!-- Header select-all (multi only) -->
              <ng-template
                gnxVirtualCheckboxHeader
                let-allRowsSelected="allRowsSelected"
                let-indeterminate="indeterminate"
                let-selectFn="selectFn"
              >
                <button
                  type="button"
                  role="checkbox"
                  [class]="'cbx cbx--' + checkboxStyle()"
                  [class.cbx--on]="allRowsSelected"
                  [class.cbx--some]="indeterminate"
                  [attr.aria-checked]="indeterminate ? 'mixed' : allRowsSelected"
                  aria-label="Select all rows"
                  (click)="selectFn(!allRowsSelected)"
                ></button>
              </ng-template>

              <!-- Row checkbox -->
              <ng-template
                gnxVirtualCheckboxCell
                let-isSelected="isSelected"
                let-onCheckboxChangeFn="onCheckboxChangeFn"
              >
                <button
                  type="button"
                  role="checkbox"
                  [class]="'cbx cbx--' + checkboxStyle()"
                  [class.cbx--on]="isSelected"
                  [attr.aria-checked]="isSelected"
                  aria-label="Select row"
                  (click)="onCheckboxChangeFn($event)"
                ></button>
              </ng-template>
            }

            <ng-template gnxVirtualCell column="createdDate" let-row>
              {{ row.createdDate | date: 'mediumDate' }}
            </ng-template>

            <ng-template gnxVirtualCell column="status" let-row>
              <span class="status" [attr.data-status]="row.status">{{ row.status }}</span>
            </ng-template>

            <ng-template gnxVirtualCell column="actions" let-row>
              <button type="button" class="btn" (click)="approve(row, $event)">Approve</button>
              <button type="button" class="btn btn--danger" (click)="reject(row, $event)">
                Reject
              </button>
            </ng-template>
          </gnx-desktop-virtual-table>
        }
      </div>
    </div>
  `,
  styleUrls: ['./page-shared.scss', './custom-checkbox.page.scss'],
})
export class CustomCheckboxPage {
  readonly dataSource = inject(PatientVirtualDataSource);
  readonly settings = inject(DemoSettings);
  readonly columns = PATIENT_COLUMNS;
  readonly ColumnMode = ColumnMode;
  readonly SelectionType = SelectionType;
  readonly styles: CheckboxStyle[] = ['round', 'square', 'switch', 'native'];

  readonly checkboxStyle = signal<CheckboxStyle>('round');
  readonly selectionType = signal<SelectionType>(SelectionType.multi);

  constructor() {
    effect(() => {
      void this.selectionType();
      this.dataSource.selection.clear();
    });
  }

  onSort(event: SortEvent<Patient>): void {
    this.dataSource.source.applySorts(event.sorts);
  }

  approve(patient: Patient, event: Event): void {
    event.stopPropagation();
    this.dataSource.approve(patient.id);
  }

  reject(patient: Patient, event: Event): void {
    event.stopPropagation();
    this.dataSource.reject(patient.id);
  }
}
