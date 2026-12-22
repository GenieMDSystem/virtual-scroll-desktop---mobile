import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  MobileVirtualListComponent,
  VirtualItemDef,
} from 'gnx-virtual-scroll';
import { PatientVirtualDataSource } from './patient.data-source';
import { Patient } from './patient.model';

/**
 * Shared mobile card list host used by feature demo pages below 768px.
 * Feature-specific toolbars live on each page — not here.
 */
@Component({
  selector: 'app-patient-mobile-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MobileVirtualListComponent, VirtualItemDef, DatePipe, FormsModule],
  templateUrl: './patient-mobile-list.html',
  styleUrl: './patient-mobile-list.scss',
})
export class PatientMobileListComponent {
  readonly dataSource = inject(PatientVirtualDataSource);

  readonly title = input('Mobile Card List');
  /** Show a compact filter row above the list */
  readonly showFilter = input(false);

  filterText = this.dataSource.source.filter();

  readonly cardHeight = (patient: Patient | null): number =>
    patient && this.needsFollowUp(patient) ? 196 : 156;

  needsFollowUp(patient: Patient): boolean {
    return patient.notes === 'Follow-up required';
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
