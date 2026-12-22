import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ColumnMode } from 'gnx-virtual-scroll';
import { PatientDesktopTableComponent } from '../demo/patient/patient-desktop-table';
import { PatientMobileListComponent } from '../demo/patient/patient-mobile-list';
import { DemoControlsComponent } from '../features/demo-settings/demo-controls';
import { DemoSettings } from '../features/demo-settings/demo-settings';

@Component({
  selector: 'app-column-widths-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DemoControlsComponent, PatientDesktopTableComponent, PatientMobileListComponent],
  template: `
    <div class="page">
      <header class="page__header">
        <h2>Column widths</h2>
        <p class="page__lead">
          ngx-datatable-style <code>ColumnMode</code>: standard (exact widths), flex (grow by
          weight), force (fill leftover). Drag any column edge to resize — siblings do not shrink.
          Column widths are a table feature; the Mobile view shows the same rows as cards.
        </p>
      </header>

      <div class="page__toolbar">
        <app-demo-controls />

        @if (!settings.isMobile()) {
          <span class="page__label">ColumnMode</span>
          <div class="page__group" role="group" aria-label="Column width mode">
            @for (mode of modes; track mode) {
              <button
                type="button"
                class="page__btn"
                [class.page__btn--active]="columnMode() === mode"
                (click)="columnMode.set(mode)"
              >
                {{ mode }}
              </button>
            }
          </div>
        }
      </div>

      <div class="page__body">
        @if (settings.isMobile()) {
          <app-patient-mobile-list title="Column widths" />
        } @else {
          <app-patient-desktop-table
            title="Column widths"
            [columnMode]="columnMode()"
            [checkboxSelection]="false"
          />
        }
      </div>
    </div>
  `,
  styleUrl: './page-shared.scss',
})
export class ColumnWidthsPage {
  readonly settings = inject(DemoSettings);
  readonly modes = [ColumnMode.standard, ColumnMode.flex, ColumnMode.force] as const;
  readonly columnMode = signal<ColumnMode>(ColumnMode.force);
}
