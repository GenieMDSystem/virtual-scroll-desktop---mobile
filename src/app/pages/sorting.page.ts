import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { SortDirection, SortPropDir, SortType } from 'gnx-virtual-scroll';
import { PATIENT_COLUMNS } from '../demo/patient/patient.columns';
import { PatientDesktopTableComponent } from '../demo/patient/patient-desktop-table';
import { PatientMobileListComponent } from '../demo/patient/patient-mobile-list';
import { PatientVirtualDataSource } from '../demo/patient/patient.data-source';
import { injectViewportMode } from '../features/viewport/viewport-mode';

@Component({
  selector: 'app-sorting-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PatientDesktopTableComponent, PatientMobileListComponent],
  template: `
    <div class="page">
      <header class="page__header">
        <h2>Sorting</h2>
        <p class="page__lead">
          Click column sort icons. Internal sorts the loaded window client-side; external emits
          <code>SortEvent</code> for the host/API. Single keeps one column; multi stacks sorts with
          order badges. Below 768px the card list has no headers, so pick a field and direction —
          sorting goes through the data source.
        </p>
      </header>

      <div class="page__toolbar">
        @if (viewport() === 'mobile') {
          <label class="page__select">
            <span>Sort by</span>
            <select (change)="setMobileSort($any($event.target).value)">
              <option value="" [selected]="!primarySort()">None</option>
              @for (col of sortableColumns; track col.key) {
                <option [value]="col.key" [selected]="primarySort()?.prop === col.key">
                  {{ col.header }}
                </option>
              }
            </select>
          </label>
          <button
            type="button"
            class="page__btn"
            [disabled]="!primarySort()"
            (click)="toggleMobileDirection()"
          >
            {{ primarySort()?.dir === 'desc' ? 'Descending' : 'Ascending' }}
          </button>
        } @else {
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
        @if (viewport() === 'mobile') {
          <app-patient-mobile-list title="Sorting" />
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
  readonly viewport = injectViewportMode();
  readonly SortType = SortType;
  readonly externalSorting = signal(true);
  readonly sortType = signal<SortType>(SortType.single);

  readonly sortableColumns = PATIENT_COLUMNS.filter((c) => c.sortable);
  readonly primarySort = computed(
    (): SortPropDir | null => this.dataSource.source.sorts()[0] ?? null,
  );

  setExternal(external: boolean): void {
    this.externalSorting.set(external);
    this.dataSource.source.clearSort();
  }

  setSortType(type: SortType): void {
    this.sortType.set(type);
    this.dataSource.source.clearSort();
  }

  setMobileSort(prop: string): void {
    const dir = this.primarySort()?.dir ?? SortDirection.asc;
    this.dataSource.source.applySorts(prop ? [{ prop, dir }] : []);
  }

  toggleMobileDirection(): void {
    const primary = this.primarySort();
    if (!primary) {
      return;
    }
    const dir = primary.dir === 'desc' ? SortDirection.asc : SortDirection.desc;
    this.dataSource.source.applySorts([{ prop: primary.prop, dir }]);
  }
}
