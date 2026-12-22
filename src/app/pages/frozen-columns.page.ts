import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { PatientDesktopTableComponent } from '../demo/patient/patient-desktop-table';
import { PatientMobileListComponent } from '../demo/patient/patient-mobile-list';
import { DemoControlsComponent } from '../features/demo-settings/demo-controls';
import { DemoSettings } from '../features/demo-settings/demo-settings';

@Component({
  selector: 'app-frozen-columns-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DemoControlsComponent, PatientDesktopTableComponent, PatientMobileListComponent],
  template: `
    <div class="page">
      <header class="page__header">
        <h2>Frozen columns</h2>
        <p class="page__lead">
          ID and Patient Name are frozen left (PIN). Horizontal scroll moves center columns while
          frozen panes stay put — three synced CDK viewports. Frozen columns are a table feature;
          the Mobile view shows the same rows as cards.
        </p>
      </header>
      <div class="page__toolbar">
        <app-demo-controls />
      </div>
      <div class="page__body">
        @if (settings.isMobile()) {
          <app-patient-mobile-list title="Frozen columns" />
        } @else {
          <app-patient-desktop-table title="Frozen columns" [checkboxSelection]="false" />
        }
      </div>
    </div>
  `,
  styleUrl: './page-shared.scss',
})
export class FrozenColumnsPage {
  readonly settings = inject(DemoSettings);
}
