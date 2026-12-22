import {
  ChangeDetectionStrategy,
  Component,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ColumnDef,
  DesktopVirtualTableComponent,
  MobileVirtualListComponent,
  VirtualCellDef,
  VirtualDataSource,
  VirtualItemDef,
} from 'gnx-virtual-scroll';
import { buildPatientsArray, fetchPatientsPage } from '../demo/patient/patient.mock-api';
import { Patient, PatientStatus } from '../demo/patient/patient.model';
import { DemoControlsComponent } from '../features/demo-settings/demo-controls';
import { DemoSettings } from '../features/demo-settings/demo-settings';

type SizeMode = 'auto' | 'fixed';
type ViewMode = 'cards' | 'table';

const ROW_COUNT = 5_000;

/** Estimates offered per view: close, rough, and deliberately far off. */
const ESTIMATES: Record<ViewMode, number[]> = {
  cards: [140, 240, 900],
  table: [44, 90, 240],
};

const SENTENCES = [
  'Reports mild chest discomfort after exercise.',
  'Blood pressure stable on current medication.',
  'Asked for a second opinion on the latest scan before scheduling surgery.',
  'Allergic to penicillin.',
  'Review lab work in two weeks and adjust the dosage if needed.',
  'Family history of diabetes; fasting glucose ordered.',
  'Discharged with a six-week physiotherapy plan.',
  'Prefers morning appointments and needs a Gujarati interpreter.',
];

/** 1–4 sentences per patient, stable across reloads. */
function summaryFor(patient: Patient): string {
  const n = Number(patient.id.slice(2)) || 0;
  const count = 1 + ((n * 7) % 4);
  const parts: string[] = [];
  for (let s = 0; s < count; s++) {
    parts.push(SENTENCES[(n + s * 3) % SENTENCES.length]);
  }
  return parts.join(' ');
}

const TABLE_COLUMNS: ColumnDef<Patient>[] = [
  { key: 'id', header: 'ID', width: 110, minWidth: 90, frozen: 'left', flex: 0 },
  { key: 'patientName', header: 'Patient', width: 170, minWidth: 130, frozen: 'left', flex: 0 },
  { key: 'summary', header: 'Summary', width: 360, minWidth: 220, flex: 1 },
  { key: 'createdDate', header: 'Created', width: 130, minWidth: 110, flex: 0 },
  { key: 'status', header: 'Status', width: 120, minWidth: 100, flex: 0 },
  {
    key: 'expand',
    header: '',
    width: 96,
    minWidth: 96,
    frozen: 'right',
    flex: 0,
    resizable: false,
  },
];

@Component({
  selector: 'app-auto-size-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DemoControlsComponent,
    MobileVirtualListComponent,
    DesktopVirtualTableComponent,
    VirtualItemDef,
    VirtualCellDef,
    DatePipe,
    DecimalPipe,
  ],
  templateUrl: './auto-size.page.html',
  styleUrls: ['./page-shared.scss', './auto-size.page.scss', './auto-size.table.scss'],
})
export class AutoSizePage {
  private readonly settings = inject(DemoSettings);
  private readonly list =
    viewChild<MobileVirtualListComponent<Patient>>(MobileVirtualListComponent);
  private readonly table =
    viewChild<DesktopVirtualTableComponent<Patient>>(DesktopVirtualTableComponent);

  private readonly memorySource = VirtualDataSource.fromArray(buildPatientsArray(ROW_COUNT), {
    trackBy: (p) => p.id,
  });
  private readonly feedSource = new VirtualDataSource<Patient>({
    fetchPage: (req) => fetchPatientsPage(req),
    trackBy: (p) => p.id,
    strategy: 'infinite',
    pageSize: 50,
  });

  readonly columns = TABLE_COLUMNS;
  readonly summary = summaryFor;

  readonly mode = signal<SizeMode>('auto');
  readonly view = computed((): ViewMode => (this.settings.isMobile() ? 'cards' : 'table'));
  readonly data = computed(() => (this.settings.data() === 'memory' ? 'memory' : 'feed'));
  readonly estimates = computed(() => ESTIMATES[this.view()]);
  readonly estimateIndex = signal(1);
  readonly estimate = computed(() => this.estimates()[this.estimateIndex()]);
  readonly jumpTo = signal(150);

  /** Expanded = expandAll XOR id is in `toggled`, so rows loaded later follow "Expand all". */
  private readonly expandAllRows = signal(false);
  private readonly toggled = signal<ReadonlySet<string>>(new Set());

  readonly source = computed(() =>
    this.data() === 'feed' ? this.feedSource : this.memorySource,
  );
  readonly rowCount = computed(() => this.source().items().length);
  readonly totalCount = computed(() => this.source().totalCount());
  readonly loading = computed(() => this.source().loading());
  readonly expandedCount = computed(() =>
    this.expandAllRows()
      ? Math.max(0, this.rowCount() - this.toggled().size)
      : this.toggled().size,
  );

  private readonly host = computed(() => (this.view() === 'cards' ? this.list() : this.table()));
  /** Copied after render: the list's inputs are only bound once its `@if` block renders. */
  readonly measuredCount = signal(0);
  readonly contentHeight = signal(0);
  readonly averageHeight = computed(() =>
    this.rowCount() ? this.contentHeight() / this.rowCount() : 0,
  );

  readonly usage = computed(() => {
    const cards = this.view() === 'cards';
    const tag = cards ? 'gnx-mobile-virtual-list' : 'gnx-desktop-virtual-table';
    const size = cards ? 'itemSize' : 'rowHeight';
    return `<${tag}
  [dataSource]="source"
  [${size}]="${this.estimate()}"
  [autoSize]="true">
  …
</${tag}>`;
  });

  constructor() {
    effect(() => {
      void this.source();
      untracked(() => this.jumpTo.set(150));
      queueMicrotask(() => this.scrollToIndex(0, 'auto'));
    });
    afterRenderEffect(() => {
      const host = this.host();
      this.measuredCount.set(host?.measuredCount() ?? 0);
      this.contentHeight.set(host?.contentHeightPx() ?? 0);
    });
  }

  isExpanded(patient: Patient): boolean {
    return (
      this.mode() === 'auto' && this.expandAllRows() !== this.toggled().has(patient.id)
    );
  }

  toggle(patient: Patient): void {
    this.toggled.update((set) => {
      const next = new Set(set);
      if (!next.delete(patient.id)) {
        next.add(patient.id);
      }
      return next;
    });
  }

  expandAll(): void {
    this.expandAllRows.set(true);
    this.toggled.set(new Set());
  }

  collapseAll(): void {
    this.expandAllRows.set(false);
    this.toggled.set(new Set());
  }

  setStatus(patient: Patient, status: PatientStatus): void {
    this.source().patchById(patient.id, (p) => ({ ...p, status }));
  }

  remeasure(): void {
    this.host()?.invalidateSizes();
  }

  /** `scrollToIndex(index)` — 0-based, same as the `#index` shown on each row. */
  jump(event: Event, behavior: ScrollBehavior = 'auto'): void {
    event.preventDefault();
    const last = Math.max(0, this.rowCount() - 1);
    const index = Math.min(Math.max(0, Math.floor(this.jumpTo()) || 0), last);
    this.jumpTo.set(index);
    this.scrollToIndex(index, behavior);
  }

  private scrollToIndex(index: number, behavior: ScrollBehavior): void {
    this.host()?.scrollToIndex(index, behavior);
  }
}
