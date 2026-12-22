import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { PatientDesktopTableComponent } from '../demo/patient/patient-desktop-table';
import { PatientMobileListComponent } from '../demo/patient/patient-mobile-list';
import { DemoControlsComponent } from '../features/demo-settings/demo-controls';
import { DemoSettings } from '../features/demo-settings/demo-settings';

@Component({
  selector: 'app-filtering-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DemoControlsComponent, PatientDesktopTableComponent, PatientMobileListComponent],
  template: `
    <div class="page">
      <header class="page__header">
        <h2>Filtering</h2>
        <p class="page__lead">
          Filter is applied on the shared data source (infinite feed re-queries; in-memory filters
          the array). Try name, ID, department, or status. The same filter drives the table and
          the mobile card list.
        </p>
      </header>
      <div class="page__toolbar">
        <app-demo-controls />
      </div>
      <div class="page__body">
        @if (settings.isMobile()) {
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
  readonly settings = inject(DemoSettings);
}
