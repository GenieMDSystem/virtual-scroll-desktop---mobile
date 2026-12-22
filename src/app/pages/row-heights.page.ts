import {
  ChangeDetectionStrategy,
  Component,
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
  VirtualItemSizeFn,
  resolveItemSizes,
  totalItemSize,
} from 'gnx-virtual-scroll';
import { buildPatientsArray, fetchPatientsPage } from '../demo/patient/patient.mock-api';
import { Patient, PatientStatus } from '../demo/patient/patient.model';
import { DemoControlsComponent } from '../features/demo-settings/demo-controls';
import { DemoSettings } from '../features/demo-settings/demo-settings';

type HeightMode = 'content' | 'fixed';
type ViewMode = 'cards' | 'table';
type DataMode = 'memory' | 'feed';

const ROW_COUNT = 5_000;

/** Card section heights in px — must match `.rh-card__*` heights in row-heights.page.scss. */
const SECTION = { top: 40, meta: 36, note: 32, details: 80, actions: 34 };
const SECTION_GAP = 8;
/** Card padding (12px × 2) + border (1px × 2) */
const CARD_CHROME = 26;
/** `.item-slot` padding-bottom in the mobile list */
const SLOT_GAP = 8;

function cardHeight(sections: number[]): number {
  const content = sections.reduce((sum, h) => sum + h, 0);
  return content + SECTION_GAP * (sections.length - 1) + CARD_CHROME + SLOT_GAP;
}

const CARD_COMPACT = cardHeight([SECTION.top, SECTION.meta]);
const CARD_NOTE = cardHeight([SECTION.top, SECTION.meta, SECTION.note]);
const CARD_EXPANDED_EXTRA =
  cardHeight([SECTION.top, SECTION.meta, SECTION.details, SECTION.actions]) - CARD_COMPACT;

/** Table line heights in px — must match `.rh-cell__*` in row-heights.table.scss. */
const TABLE_LINE = 20;
const TABLE_EXTRA_LINE = 24;
const TABLE_ROW_PADDING = 24;

function tableRowHeight(extraLines: number): number {
  return TABLE_LINE + extraLines * TABLE_EXTRA_LINE + TABLE_ROW_PADDING;
}

const TABLE_COMPACT = tableRowHeight(0);
const TABLE_NOTE = tableRowHeight(1);
const TABLE_EXPANDED_EXTRA = 2 * TABLE_EXTRA_LINE;

const TABLE_COLUMNS: ColumnDef<Patient>[] = [
  { key: 'id', header: 'ID', width: 110, minWidth: 90, frozen: 'left', flex: 0 },
  { key: 'patientName', header: 'Patient', width: 190, minWidth: 150, frozen: 'left', flex: 0 },
  { key: 'createdDate', header: 'Created', width: 130, minWidth: 110, flex: 0 },
  { key: 'details', header: 'Details', width: 320, minWidth: 220, flex: 1 },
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
  selector: 'app-row-heights-page',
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
  templateUrl: './row-heights.page.html',
  styleUrls: ['./page-shared.scss', './row-heights.page.scss', './row-heights.table.scss'],
})
export class RowHeightsPage {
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

  readonly mode = signal<HeightMode>('content');
  readonly view = computed((): ViewMode => (this.settings.isMobile() ? 'cards' : 'table'));
  readonly data = computed((): DataMode => (this.settings.data() === 'memory' ? 'memory' : 'feed'));
  readonly jumpTo = signal(1);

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
  readonly contentHeight = computed(() =>
    totalItemSize(
      resolveItemSizes(
        this.source().items(),
        this.view() === 'cards' ? this.cardSize() : this.tableSize(),
      ),
    ),
  );
  readonly averageHeight = computed(() =>
    this.rowCount() ? this.contentHeight() / this.rowCount() : 0,
  );

  readonly heights = computed(() =>
    this.view() === 'cards'
      ? { compact: CARD_COMPACT, note: CARD_NOTE, expanded: CARD_EXPANDED_EXTRA }
      : { compact: TABLE_COMPACT, note: TABLE_NOTE, expanded: TABLE_EXPANDED_EXTRA },
  );
  readonly fixedHeight = computed(() => this.heights().note);

  readonly usage = computed(() => {
    const { compact, note } = this.heights();
    const tag = this.view() === 'cards' ? 'gnx-mobile-virtual-list' : 'gnx-desktop-virtual-table';
    const input = this.view() === 'cards' ? 'itemSize' : 'rowHeight';
    return `rowHeight = (p: Patient | null) =>
  p?.notes ? ${note} : ${compact};

<${tag}
  [dataSource]="source"
  [${input}]="rowHeight" />`;
  });

  readonly cardHeight: VirtualItemSizeFn<Patient> = (patient) => {
    if (!patient) {
      return CARD_COMPACT;
    }
    const sections = [SECTION.top, SECTION.meta];
    if (this.hasNote(patient)) {
      sections.push(SECTION.note);
    }
    if (this.isExpanded(patient)) {
      sections.push(SECTION.details, SECTION.actions);
    }
    return cardHeight(sections);
  };

  readonly tableRowHeight: VirtualItemSizeFn<Patient> = (patient) => {
    if (!patient) {
      return TABLE_COMPACT;
    }
    let extra = this.hasNote(patient) ? 1 : 0;
    if (this.isExpanded(patient)) {
      extra += 2;
    }
    return tableRowHeight(extra);
  };

  readonly cardSize = computed<number | VirtualItemSizeFn<Patient>>(() =>
    this.mode() === 'fixed' ? CARD_NOTE : this.cardHeight,
  );
  readonly tableSize = computed<number | VirtualItemSizeFn<Patient>>(() =>
    this.mode() === 'fixed' ? TABLE_NOTE : this.tableRowHeight,
  );

  hasNote(patient: Patient): boolean {
    return patient.notes === 'Follow-up required';
  }

  isExpanded(patient: Patient): boolean {
    return (
      this.mode() === 'content' && this.expandAllRows() !== this.toggled().has(patient.id)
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

  constructor() {
    effect(() => {
      void this.source();
      untracked(() => this.jumpTo.set(1));
      queueMicrotask(() => this.scrollToIndex(0, 'auto'));
    });
  }

  setStatus(patient: Patient, status: PatientStatus): void {
    this.source().patchById(patient.id, (p) => ({ ...p, status }));
  }

  jump(event: Event): void {
    event.preventDefault();
    const row = Math.min(Math.max(1, Math.floor(this.jumpTo()) || 1), this.rowCount());
    this.jumpTo.set(row);
    this.scrollToIndex(row - 1, 'smooth');
  }

  private scrollToIndex(index: number, behavior: ScrollBehavior): void {
    this.list()?.scrollToIndex(index, behavior);
    this.table()?.scrollToIndex(index, behavior);
  }
}
