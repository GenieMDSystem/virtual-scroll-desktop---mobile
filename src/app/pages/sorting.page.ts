import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { SortType } from 'gnx-virtual-scroll';
import { PatientDesktopTableComponent } from '../demo/patient/patient-desktop-table';
import { PatientMobileListComponent } from '../demo/patient/patient-mobile-list';
import { PatientVirtualDataSource } from '../demo/patient/patient.data-source';
import { DemoControlsComponent } from '../features/demo-settings/demo-controls';
import { DemoSettings } from '../features/demo-settings/demo-settings';

@Component({
  selector: 'app-sorting-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DemoControlsComponent, PatientDesktopTableComponent, PatientMobileListComponent],
  template: `
    <div class="page">
      <header class="page__header">
        <h2>Sorting</h2>
        <p class="page__lead">
          Internal sorts the loaded rows client-side; external emits <code>SortEvent</code> for
          the host/API. The table sorts from column icons (single or multi). The mobile list has
          the same internal / external modes with a built-in "Sort by" bar, since cards have no
          headers.
        </p>
      </header>

      <div class="page__toolbar">
        <app-demo-controls />

        <span class="page__label">Mode</span>
        <div class="page__group" role="group" aria-label="Sorting mode">
          <button
            type="button"
            class="page__btn"
            [class.page__btn--active]="!externalSorting()"
            (click)="setExternal(false)"
          >
            Internal
          </button>
          <button
            type="button"
            class="page__btn"
            [class.page__btn--active]="externalSorting()"
            (click)="setExternal(true)"
          >
            External
          </button>
        </div>

        @if (!settings.isMobile()) {
          <span class="page__label">Type</span>
          <div class="page__group" role="group" aria-label="Sort type">
            <button
              type="button"
              class="page__btn"
              [class.page__btn--active]="sortType() === SortType.single"
              (click)="setSortType(SortType.single)"
            >
              Single
            </button>
            <button
              type="button"
              class="page__btn"
              [class.page__btn--active]="sortType() === SortType.multi"
              (click)="setSortType(SortType.multi)"
            >
              Multi
            </button>
          </div>
        }

        @if (dataSource.source.sorts(); as sorts) {
          @if (sorts.length) {
            <span class="page__meta">
              Active:
              @for (s of sorts; track s.prop; let i = $index) {
                @if (i > 0) {
                  ,
                }
                {{ s.prop }} {{ s.dir }}
              }
            </span>
          }
        }
      </div>

      <div class="page__body">
        @if (settings.isMobile()) {
          <app-patient-mobile-list
            title="Sorting"
            [sortable]="true"
            [externalSorting]="externalSorting()"
          />
        } @else {
          <app-patient-desktop-table
            title="Sorting"
            [externalSorting]="externalSorting()"
            [sortType]="sortType()"
            [checkboxSelection]="false"
          />
        }
      </div>
    </div>
  `,
  styleUrl: './page-shared.scss',
})
export class SortingPage {
  readonly dataSource = inject(PatientVirtualDataSource);
  readonly settings = inject(DemoSettings);
  readonly SortType = SortType;
  readonly externalSorting = signal(true);
  readonly sortType = signal<SortType>(SortType.single);

  setExternal(external: boolean): void {
    this.externalSorting.set(external);
    this.dataSource.source.clearSort();
  }

  setSortType(type: SortType): void {
    this.sortType.set(type);
    this.dataSource.source.clearSort();
  }
}
