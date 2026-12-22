import { ChangeDetectionStrategy, Component } from '@angular/core';
import { PatientDesktopTableComponent } from '../demo/patient/patient-desktop-table';
import { PatientMobileListComponent } from '../demo/patient/patient-mobile-list';
import { injectViewportMode } from '../features/viewport/viewport-mode';

@Component({
  selector: 'app-filtering-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PatientDesktopTableComponent, PatientMobileListComponent],
  template: `
    <div class="page">
      <header class="page__header">
        <h2>Filtering</h2>
        <p class="page__lead">
          Filter is applied on the shared data source (remote strategies re-query; static filters
          the in-memory array). Try name, ID, department, or status. Below 768px the same filter
          drives the mobile card list.
        </p>
      </header>
      <div class="page__body">
        @if (viewport() === 'mobile') {
          <app-patient-mobile-list title="Filtering" [showFilter]="true" />
        } @else {
          <app-patient-desktop-table
            title="Filtering"
            [showFilter]="true"
            [checkboxSelection]="false"
          />
        }
      </div>
    </div>
  `,
  styleUrl: './page-shared.scss',
})
export class FilteringPage {
  readonly viewport = injectViewportMode();
}
