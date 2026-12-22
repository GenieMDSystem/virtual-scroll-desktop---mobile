import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  MobileVirtualListComponent,
  SelectionType,
  SortEvent,
  VirtualItemDef,
} from 'gnx-virtual-scroll';
import { PATIENT_COLUMNS } from './patient.columns';
import { PatientVirtualDataSource } from './patient.data-source';
import { Patient } from './patient.model';

/**
 * Shared mobile card list host used by feature demo pages.
 * Feature-specific toolbars live on each page — not here.
 */
@Component({
  selector: 'app-patient-mobile-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MobileVirtualListComponent, VirtualItemDef, DatePipe, DecimalPipe, FormsModule],
  templateUrl: './patient-mobile-list.html',
  styleUrl: './patient-mobile-list.scss',
})
export class PatientMobileListComponent {
  readonly dataSource = inject(PatientVirtualDataSource);
  readonly columns = PATIENT_COLUMNS;

  readonly title = input('Mobile Card List');
  /** Show a compact filter row above the list */
  readonly showFilter = input(false);
  /** Show the list's built-in "Sort by" bar */
  readonly sortable = input(false);
  readonly externalSorting = input(true);
  /** Show a checkbox on each card + selection count */
  readonly selectable = input(false);
  readonly selectionType = input<SelectionType | `${SelectionType}`>(SelectionType.multi);

  filterText = this.dataSource.source.filter();

  /** Card content (166px / 205px with the note) + 8px slot gap, rounded up. */
  readonly cardHeight = (patient: Patient | null): number =>
    patient && this.needsFollowUp(patient) ? 216 : 176;

  readonly onSort = (event: SortEvent<Patient>): void => {
    if (this.externalSorting()) {
      this.dataSource.source.applySorts(event.sorts);
    }
  };

  needsFollowUp(patient: Patient): boolean {
    return patient.notes === 'Follow-up required';
  }

  isSelected(patient: Patient): boolean {
    return this.dataSource.selection.isSelected(patient);
  }

  toggleSelected(patient: Patient): void {
    const selection = this.dataSource.selection;
    if (this.selectionType() === SelectionType.single) {
      selection.handleSingleClick(patient);
    } else {
      selection.toggle(patient);
    }
  }

  clearSelection(): void {
    this.dataSource.selection.clear();
  }

  applyFilter(): void {
    this.dataSource.setFilter(this.filterText);
  }

  clearFilter(): void {
    this.filterText = '';
    this.dataSource.setFilter('');
  }

  approve(patient: Patient): void {
    this.dataSource.approve(patient.id);
  }

  reject(patient: Patient): void {
    this.dataSource.reject(patient.id);
  }

  report(patient: Patient): void {
    console.info('Report patient', patient.id);
  }
}
