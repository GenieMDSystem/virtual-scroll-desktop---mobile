import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { NEVER, Observable, delay, of, switchMap, throwError, timer } from 'rxjs';
import {
  ColumnMode,
  DesktopVirtualTableComponent,
  MobileVirtualListComponent,
  PageRequest,
  PageResult,
  SelectionModel,
  SortEvent,
  VirtualCellDef,
  VirtualDataSource,
  VirtualItemDef,
  VirtualLoadingDef,
  VirtualNoDataDef,
} from 'gnx-virtual-scroll';
import { PATIENT_COLUMNS } from '../demo/patient/patient.columns';
import { fetchPatientsPage } from '../demo/patient/patient.mock-api';
import { Patient } from '../demo/patient/patient.model';
import { DemoControlsComponent } from '../features/demo-settings/demo-controls';
import { DemoSettings } from '../features/demo-settings/demo-settings';

type Scenario = 'data' | 'empty' | 'error' | 'pending';
type Design = 'built-in' | 'custom';

/**
 * Custom loading / no-data content via `gnxVirtualLoading` and
 * `gnxVirtualNoData`, on both the desktop table and the mobile list.
 * Uses its own data source so the API outcome can be switched.
 */
@Component({
  selector: 'app-loading-states-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DemoControlsComponent,
    DesktopVirtualTableComponent,
    MobileVirtualListComponent,
    VirtualCellDef,
    VirtualItemDef,
    VirtualLoadingDef,
    VirtualNoDataDef,
    NgTemplateOutlet,
    DatePipe,
  ],
  templateUrl: './loading-states.page.html',
  styleUrls: ['./page-shared.scss', './loading-states.page.scss'],
})
export class LoadingStatesPage {
  readonly settings = inject(DemoSettings);
  readonly ColumnMode = ColumnMode;
  readonly columns = PATIENT_COLUMNS.filter((c) => c.key !== 'actions');

  readonly scenarios: { id: Scenario; label: string }[] = [
    { id: 'data', label: 'Has data' },
    { id: 'empty', label: 'No data' },
    { id: 'error', label: 'Error' },
    { id: 'pending', label: 'Never resolves' },
  ];
  readonly designs: Design[] = ['custom', 'built-in'];
  readonly delays = [300, 1500, 3000];
  readonly skeletonRows = Array.from({ length: 8 }, (_, i) => i);
  readonly skeletonCards = [0, 1, 2];

  readonly scenario = signal<Scenario>('data');
  readonly design = signal<Design>('custom');
  readonly delayMs = signal(1500);

  readonly source = new VirtualDataSource<Patient>({
    fetchPage: (req) => this.fetchPage(req),
    trackBy: (p) => p.id,
    strategy: 'infinite',
    pageSize: 30,
  });

  readonly selection = new SelectionModel<Patient>((p) => p.id);

  setScenario(scenario: Scenario): void {
    this.scenario.set(scenario);
    this.selection.clear();
    this.source.reload();
  }

  onSort(event: SortEvent<Patient>): void {
    this.source.applySorts(event.sorts);
  }

  private fetchPage(req: PageRequest): Observable<PageResult<Patient>> {
    const ms = this.delayMs();
    switch (this.scenario()) {
      case 'empty':
        return of({ items: [], totalCount: 0, hasMore: false }).pipe(delay(ms));
      case 'error':
        return timer(ms).pipe(
          switchMap(() =>
            throwError(() => new Error('Patient service unavailable (503).')),
          ),
        );
      case 'pending':
        return NEVER;
      default:
        return fetchPatientsPage(req).pipe(delay(ms));
    }
  }
}
