import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { SelectionType } from 'gnx-virtual-scroll';
import { PatientDesktopTableComponent } from '../demo/patient/patient-desktop-table';
import { PatientMobileListComponent } from '../demo/patient/patient-mobile-list';
import { PatientVirtualDataSource } from '../demo/patient/patient.data-source';
import { DemoControlsComponent } from '../features/demo-settings/demo-controls';
import { DemoSettings } from '../features/demo-settings/demo-settings';

@Component({
  selector: 'app-selection-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DemoControlsComponent, PatientDesktopTableComponent, PatientMobileListComponent],
  template: `
    <div class="page">
      <header class="page__header">
        <h2>Selection</h2>
        <p class="page__lead">
          <strong>Multi</strong> — click row or checkbox to toggle; header select-all;
          Shift range; ⌘/Ctrl+A. <strong>Single</strong> — one row at a time; click again to
          clear. Esc clears in both modes. On mobile, each card has a checkbox backed by the same
          <code>SelectionModel</code>, so the selection carries over between views.
        </p>
      </header>

      <div class="page__toolbar">
        <app-demo-controls />

        <span class="page__label">SelectionType</span>
        <div class="page__group" role="group" aria-label="Selection type">
          <button
            type="button"
            class="page__btn"
            [class.page__btn--active]="selectionType() === SelectionType.single"
            (click)="setType(SelectionType.single)"
          >
            Single
          </button>
          <button
            type="button"
            class="page__btn"
            [class.page__btn--active]="selectionType() === SelectionType.multi"
            (click)="setType(SelectionType.multi)"
          >
            Multi
          </button>
        </div>
      </div>

      <div class="page__body">
        @if (settings.isMobile()) {
          <app-patient-mobile-list
            title="Selection"
            [selectable]="true"
            [selectionType]="selectionType()"
          />
        } @else {
          <app-patient-desktop-table
            title="Selection"
            [checkboxSelection]="true"
            [selectionType]="selectionType()"
            [showSelectionMeta]="true"
          />
        }
      </div>
    </div>
  `,
  styleUrl: './page-shared.scss',
})
export class SelectionPage {
  readonly dataSource = inject(PatientVirtualDataSource);
  readonly settings = inject(DemoSettings);
  readonly SelectionType = SelectionType;
  readonly selectionType = signal<SelectionType>(SelectionType.multi);

  constructor() {
    effect(() => {
      void this.selectionType();
      this.dataSource.selection.clear();
    });
  }

  setType(type: SelectionType): void {
    this.selectionType.set(type);
  }
}
