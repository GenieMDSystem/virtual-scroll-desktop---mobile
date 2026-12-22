import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  NgZone,
  QueryList,
  ViewChild,
  ViewChildren,
  computed,
  contentChild,
  contentChildren,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { ListRange } from '@angular/cdk/collections';
import {
  CdkVirtualScrollViewport,
  ScrollingModule,
} from '@angular/cdk/scrolling';
import { VirtualDataSource } from '../../data-source/virtual-data-source';
import { VirtualCellDef } from '../../directives/virtual-cell.directive';
import { VirtualHeaderDef } from '../../directives/virtual-header.directive';
import {
  VirtualCheckboxCellDef,
  VirtualCheckboxHeaderDef,
} from '../../directives/virtual-checkbox.directive';
import {
  VirtualSkeletonDef,
  withSkeletonRows,
} from '../../directives/virtual-skeleton.directive';
import {
  VirtualLoadingDef,
  VirtualNoDataDef,
  buildStateContext,
} from '../../directives/virtual-state.directive';
import {
  ColumnDef,
  ColumnMode,
  ColumnView,
  RowId,
  SelectionType,
  SortDirection,
  SortEvent,
  SortPropDir,
  SortType,
  VirtualCellContext,
  VirtualCheckboxCellContext,
  VirtualCheckboxHeaderContext,
  VirtualHeaderContext,
  VirtualItemSizeFn,
  VirtualSkeletonContext,
  VirtualStateContext,
} from '../../models/virtual-scroll.models';
import {
  AutoSizeMeasurer,
  resolveMeasuredSizes,
} from '../../scrolling/auto-size-measurer';
import { MeasureSlot } from '../../scrolling/measure-slot.directive';
import {
  VariableSizeVirtualScroll,
  resolveItemSizes,
  totalItemSize,
} from '../../scrolling/variable-size-virtual-scroll.directive';
import { SelectionModel } from '../../selection/selection-model';
import {
  buildColumnViewsFromWidths,
  fitColumnsToContainer,
  resolveColumnMeta,
  totalColumnsWidth,
} from '../../utils/column-layout';
import {
  buildSortEvent,
  dirForProp,
  nextSorts,
  orderForProp,
  sortItemsInternal,
} from '../../utils/sort';

const DEFAULT_ROW_HEIGHT = 44;

interface ResizeSession {
  key: string;
  startX: number;
  startWidth: number;
  minWidth: number;
  maxWidth: number;
}

/**
 * Three-pane virtual table: frozen left | scrollable center | frozen right.
 * Sorting mirrors ngx-datatable: internal (client) vs external (server/API).
 * Column widths mirror ngx-datatable {@link ColumnMode}.
 */
@Component({
  selector: 'gnx-desktop-virtual-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScrollingModule,
    VariableSizeVirtualScroll,
    MeasureSlot,
    DecimalPipe,
    NgTemplateOutlet,
  ],
  templateUrl: './desktop-virtual-table.html',
  styleUrl: './desktop-virtual-table.scss',
})
export class DesktopVirtualTableComponent<T> implements AfterViewInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly ngZone = inject(NgZone);

  readonly dataSource = input.required<VirtualDataSource<T>>();
  readonly columns = input.required<ColumnDef<T>[]>();
  /**
   * Row height in px.
   * - number — every row has the same height
   * - function — per-row height, `(row, index) => px`; `row` is null while it
   *   is still loading. Signals read inside the function are tracked, so
   *   heights update when they change (e.g. expand / collapse).
   *
   * With {@link autoSize} this is only the estimate for rows that have not
   * been rendered (measured) yet.
   */
  readonly rowHeight = input<number | VirtualItemSizeFn<T>>(DEFAULT_ROW_HEIGHT);
  /**
   * Measure rendered rows: each row is as tall as its tallest cell (cells
   * wrap their text). All three panes share that height. Unmeasured rows use
   * {@link rowHeight} as an estimate.
   */
  readonly autoSize = input(false);
  readonly ariaLabel = input('Virtual table');
  readonly title = input('Desktop Virtual Table');
  /** Show the metrics line (counts, widths, modes) under the title. */
  readonly showDebugInfo = input(true);
  /**
   * Zebra-stripe rows. Rows always get `table-row--even` / `table-row--odd`
   * (0-based data index) for custom styling; this only applies the default
   * stripe background (`--gnx-row-stripe`).
   */
  readonly striped = input(false);
  /**
   * ngx-datatable-compatible width mode.
   * Drag-resize stays available in every mode.
   */
  readonly columnMode = input<ColumnMode | `${ColumnMode}`>(ColumnMode.force);
  /**
   * @deprecated Prefer {@link columnMode}.
   * `false` forces {@link ColumnMode.standard}; `true` defers to columnMode.
   */
  readonly fitToContainer = input(true);
  readonly selection = input<SelectionModel<T> | null>(null);
  /**
   * Show a frozen checkbox column + header select-all (indeterminate when partial).
   * Requires {@link selection}. Default true when selection is provided.
   * Header select-all is only shown for {@link SelectionType.multi}.
   */
  readonly checkboxSelection = input(true);
  readonly checkboxColumnWidth = input(44);
  /**
   * ngx-datatable-style selection:
   * - single — one row; click again to clear
   * - multi — multiple rows (default)
   */
  readonly selectionType = input<SelectionType | `${SelectionType}`>(
    SelectionType.multi,
  );

  /**
   * ngx-datatable-compatible flag.
   * - `false` (internal): sort currently loaded rows in the table
   * - `true` (external): host/API sorts from {@link sort} / {@link sortChange}
   */
  readonly externalSorting = input(true);

  /**
   * ngx-datatable {@link SortType}:
   * - single — one column at a time (default)
   * - multi — stack multiple column sorts
   */
  readonly sortType = input<SortType | `${SortType}`>(SortType.single);

  /** Fired on every sort-icon click (internal and external). */
  readonly sort = output<SortEvent<T>>();

  /** Optional callback (same payload as {@link sort}). */
  readonly sortChange = input<(event: SortEvent<T>) => void>(() => undefined);

  /** Default loading text when no `gnxVirtualLoading` template is projected. */
  readonly loadingMessage = input('Loading…');
  /** Default no-data text when no `gnxVirtualNoData` template is projected. */
  readonly noDataMessage = input('No data to display');
  /**
   * Skeleton rows shown while loading, through the real column layout:
   * instead of the spinner while the first page loads (a `gnxVirtualLoading`
   * template still wins), and appended while the next infinite / cursor page
   * loads. 0 turns skeleton loading off.
   */
  readonly skeletonCount = input(0);

  readonly cellDefs = contentChildren(VirtualCellDef);
  readonly headerDefs = contentChildren(VirtualHeaderDef);
  readonly checkboxHeaderDef = contentChild(VirtualCheckboxHeaderDef);
  readonly checkboxCellDef = contentChild(VirtualCheckboxCellDef);
  readonly loadingDef = contentChild(VirtualLoadingDef);
  readonly noDataDef = contentChild(VirtualNoDataDef);
  readonly skeletonDefs = contentChildren(VirtualSkeletonDef);

  @ViewChild('tableFrame') private tableFrame!: ElementRef<HTMLElement>;
  @ViewChild('centerHeader') private centerHeader!: ElementRef<HTMLElement>;
  @ViewChild('centerHeaderInner')
  private centerHeaderInner!: ElementRef<HTMLElement>;
  @ViewChild('centerViewport') private centerVp!: CdkVirtualScrollViewport;
  @ViewChild('centerViewport', { read: VariableSizeVirtualScroll })
  private centerSizing?: VariableSizeVirtualScroll;
  @ViewChildren(CdkVirtualScrollViewport)
  private viewports!: QueryList<CdkVirtualScrollViewport>;

  /**
   * Measured row heights for {@link autoSize}. Each cell's content wrapper is
   * measured; the row is its tallest cell plus the row's own borders, rounded
   * up: rows keep an explicit height, so whole pixels keep all panes aligned.
   */
  readonly measurer = new AutoSizeMeasurer({
    zone: this.ngZone,
    adjust: (element, px) => {
      const row = element.closest<HTMLElement>('.table-row');
      return Math.ceil(px + (row ? row.offsetHeight - row.clientHeight : 0) - 0.01);
    },
  });

  private readonly baseWidths = signal<Record<string, number>>({});
  readonly containerWidth = signal(0);
  readonly resizingKey = signal<string | null>(null);
  /** Shared hover index so frozen + center panes highlight together */
  readonly hoveredRowIndex = signal<number | null>(null);
  /** Client-side sorts when externalSorting=false */
  private readonly internalSorts = signal<SortPropDir[]>([]);
  /** Center pane horizontal scrollbar height, kept clear of the state layer */
  readonly hScrollbarPx = signal(0);

  private resizeSession: ResizeSession | null = null;
  private frameObserver: ResizeObserver | null = null;
  private syncingVertical = false;

  /**
   * Exact flex cell size so header (PIN/sort) and body cells share the same
   * width — prevents vertical grid lines drifting while scrolling.
   */
  sizeStyle(width: number): Record<string, string> {
    const px = `${Math.round(width)}px`;
    return {
      flex: `0 0 ${px}`,
      width: px,
      'min-width': px,
      'max-width': px,
    };
  }

  readonly resolvedSortType = computed((): SortType => {
    return this.sortType() === SortType.multi
      ? SortType.multi
      : SortType.single;
  });

  readonly activeSorts = computed(() =>
    this.externalSorting()
      ? this.dataSource().sorts()
      : this.internalSorts(),
  );

  /** Rows bound to CDK — internally sorted when externalSorting=false */
  readonly displayItems = computed(() => {
    const items = this.dataSource().items();
    if (this.externalSorting()) {
      return items;
    }
    const sorts = this.internalSorts();
    if (!sorts.length) {
      return items;
    }
    return sortItemsInternal(items, sorts, this.columns());
  });

  readonly viewState = computed(() => this.dataSource().viewState());

  /** Rows bound to CDK in all three panes: display rows plus skeleton rows. */
  readonly renderItems = computed(() =>
    withSkeletonRows(
      this.displayItems(),
      this.dataSource(),
      this.skeletonCount(),
      !this.loadingDef(),
    ),
  );

  /** Context for the loading / no-data layer; null while rows (or skeletons) show. */
  readonly stateContext = computed((): VirtualStateContext | null => {
    const state = this.viewState();
    if (state === 'ready' || this.renderItems().length > 0) {
      return null;
    }
    return buildStateContext(this.dataSource(), state);
  });

  readonly skeletonTemplates = computed(() => {
    const byColumn = new Map<string, VirtualSkeletonDef<T>['templateRef']>();
    let fallback: VirtualSkeletonDef<T>['templateRef'] | null = null;
    for (const def of this.skeletonDefs()) {
      const key = def.column();
      if (key) {
        byColumn.set(key, def.templateRef);
      } else {
        fallback ??= def.templateRef;
      }
    }
    return { byColumn, fallback };
  });

  /** Resolved height per rendered row index (shared by all three panes). */
  readonly rowSizes = computed(() => {
    if (!this.autoSize()) {
      return resolveItemSizes(this.renderItems(), this.rowHeight());
    }
    this.measurer.version();
    return resolveMeasuredSizes(
      this.renderItems(),
      this.rowHeight(),
      this.dataSource().trackByIndex,
      this.measurer,
    );
  });

  readonly contentHeightPx = computed(() => totalItemSize(this.rowSizes()));

  /** Typical row height, used to size the render buffers. */
  readonly bufferBasePx = computed(() => {
    const size = this.rowHeight();
    if (typeof size === 'number' && !this.autoSize()) {
      return size;
    }
    const count = this.rowSizes().length;
    if (count) {
      return this.autoSize()
        ? Math.round(this.contentHeightPx() / count)
        : this.contentHeightPx() / count;
    }
    return typeof size === 'number' ? size : DEFAULT_ROW_HEIGHT;
  });

  /** Rows with a measured height ({@link autoSize}). */
  readonly measuredCount = computed(() => {
    this.measurer.version();
    return this.autoSize() ? this.measurer.count : 0;
  });

  readonly columnMetas = computed(() =>
    this.columns().map((c) => resolveColumnMeta(c)),
  );

  /** Effective mode after applying deprecated fitToContainer override. */
  readonly resolvedColumnMode = computed((): ColumnMode => {
    if (!this.fitToContainer()) {
      return ColumnMode.standard;
    }
    switch (this.columnMode()) {
      case ColumnMode.standard:
      case 'standard':
        return ColumnMode.standard;
      case ColumnMode.flex:
      case 'flex':
        return ColumnMode.flex;
      case ColumnMode.force:
      case 'force':
      default:
        return ColumnMode.force;
    }
  });

  readonly liveWidths = computed(() => {
    const metas = this.columnMetas();
    const base = this.ensureBaseWidths(metas);
    const mode = this.resolvedColumnMode();
    if (mode === ColumnMode.standard) {
      return base;
    }
    const checkboxW = this.showCheckboxColumn()
      ? this.checkboxColumnWidth()
      : 0;
    const frozenSum =
      metas
        .filter((m) => m.frozen)
        .reduce((s, m) => s + (base[m.key] ?? m.width), 0) + checkboxW;
    const centerMetas = metas.filter((m) => !m.frozen);
    const centerBase: Record<string, number> = {};
    for (const m of centerMetas) {
      centerBase[m.key] = base[m.key] ?? m.width;
    }
    const fittedCenter = fitColumnsToContainer(
      centerMetas,
      Math.max(0, this.containerWidth() - frozenSum),
      centerBase,
      mode,
    );
    return { ...base, ...fittedCenter };
  });

  readonly columnViews = computed(() =>
    buildColumnViewsFromWidths(this.columns(), this.liveWidths()),
  );

  readonly leftCols = computed(() =>
    this.columnViews().filter((c) => c.frozen === 'left'),
  );
  readonly centerCols = computed(() =>
    this.columnViews().filter((c) => !c.frozen),
  );
  readonly rightCols = computed(() =>
    this.columnViews().filter((c) => c.frozen === 'right'),
  );

  readonly showCheckboxColumn = computed(
    () => this.checkboxSelection() && this.selection() != null,
  );

  readonly resolvedSelectionType = computed((): SelectionType => {
    return this.selectionType() === SelectionType.single
      ? SelectionType.single
      : SelectionType.multi;
  });

  readonly showHeaderSelectAll = computed(
    () =>
      this.showCheckboxColumn() &&
      this.resolvedSelectionType() === SelectionType.multi,
  );

  readonly leftWidth = computed(
    () =>
      totalColumnsWidth(this.leftCols()) +
      (this.showCheckboxColumn() ? this.checkboxColumnWidth() : 0),
  );
  readonly centerWidth = computed(() => totalColumnsWidth(this.centerCols()));
  readonly rightWidth = computed(() => totalColumnsWidth(this.rightCols()));
  readonly tableWidth = computed(
    () => this.leftWidth() + this.centerWidth() + this.rightWidth(),
  );

  /** none | some (indeterminate) | all — for header checkbox */
  readonly headerSelectState = computed(() => {
    const sel = this.selection();
    if (!sel || !this.showCheckboxColumn()) {
      return 'none' as const;
    }
    // Depend on selection signals for OnPush updates
    sel.ids();
    sel.count();
    return sel.getSelectAllState(this.displayItems());
  });

  readonly headerChecked = computed(() => this.headerSelectState() === 'all');
  readonly headerIndeterminate = computed(
    () => this.headerSelectState() === 'some',
  );

  readonly cellTemplateMap = computed(() => {
    const map = new Map<string, VirtualCellDef<T>['templateRef']>();
    for (const def of this.cellDefs()) {
      map.set(def.column(), def.templateRef);
    }
    return map;
  });

  readonly headerTemplateMap = computed(() => {
    const map = new Map<string, VirtualHeaderDef<T>['templateRef']>();
    for (const def of this.headerDefs()) {
      map.set(def.column(), def.templateRef);
    }
    return map;
  });

  private readonly initEffect = effect(() => {
    void this.dataSource().init();
  });

  private measuredWidths: string | null = null;
  /** Column widths decide where cell text wraps: re-measure when any changes. */
  private readonly autoSizeEffect = effect(() => {
    if (!this.autoSize()) {
      this.measuredWidths = null;
      if (untracked(() => this.measurer.count)) {
        this.measurer.invalidateAll();
      }
      return;
    }
    const widths = this.columnViews()
      .map((c) => `${c.key}:${Math.round(c.width)}`)
      .join('|');
    untracked(() => {
      if (this.measuredWidths !== null && this.measuredWidths !== widths) {
        this.measurer.invalidateAll();
      }
      this.measuredWidths = widths;
    });
  });

  private dataSourceSeen = false;
  /** A new data source or a full reset may bring different rows under the same keys. */
  private readonly resetEffect = effect(() => {
    this.dataSource().resetCount();
    untracked(() => {
      if (this.dataSourceSeen) {
        this.measurer.invalidateAll();
      }
      this.dataSourceSeen = true;
    });
  });

  /** Drop client sorts when switching to external mode */
  private readonly sortingModeEffect = effect(() => {
    if (this.externalSorting()) {
      this.internalSorts.set([]);
    }
  });

  private readonly sortTypeEffect = effect(() => {
    // Changing single ↔ multi clears client sorts so order stays coherent
    void this.resolvedSortType();
    this.internalSorts.set([]);
  });

  private readonly columnsEffect = effect(() => {
    const cols = this.columns();
    const next: Record<string, number> = { ...this.baseWidths() };
    let changed = false;
    for (const col of cols) {
      if (next[col.key] == null) {
        next[col.key] = resolveColumnMeta(col).width;
        changed = true;
      }
    }
    for (const key of Object.keys(next)) {
      if (!cols.some((c) => c.key === key)) {
        delete next[key];
        changed = true;
      }
    }
    if (changed) {
      this.baseWidths.set(next);
    }
  });

  private readonly onPointerMove = (event: PointerEvent): void => {
    const session = this.resizeSession;
    if (!session) {
      return;
    }
    const delta = event.clientX - session.startX;
    const next = Math.round(
      Math.max(
        session.minWidth,
        Math.min(session.maxWidth, session.startWidth + delta),
      ),
    );
    this.baseWidths.update((widths) => ({ ...widths, [session.key]: next }));
    queueMicrotask(() => {
      const el = this.centerVp?.elementRef.nativeElement;
      if (el) {
        this.syncCenterHeaderX(el.scrollLeft);
      }
    });
  };

  private readonly onPointerUp = (): void => {
    if (!this.resizeSession) {
      return;
    }
    this.resizeSession = null;
    this.resizingKey.set(null);
    document.body.classList.remove('gnx-col-resizing');
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
  };

  ngAfterViewInit(): void {
    const center = this.centerVp;
    const panes = this.viewports.toArray();

    const onCenterScroll = (): void => {
      const top = center.measureScrollOffset('top');
      const left = center.elementRef.nativeElement.scrollLeft;

      this.syncCenterHeaderX(left);

      if (!this.syncingVertical) {
        this.syncingVertical = true;
        for (const pane of panes) {
          if (pane === center) continue;
          if (pane.measureScrollOffset('top') !== top) {
            pane.scrollToOffset(top, 'auto');
          }
        }
        this.syncingVertical = false;
      }
    };

    const notifyRange = (range: ListRange): void => {
      this.ngZone.run(() =>
        this.dataSource().onViewportRange(range.start, range.end),
      );
    };
    const rangeSub = center.renderedRangeStream.subscribe(notifyRange);
    notifyRange(center.getRenderedRange());

    const centerEl = center.elementRef.nativeElement;
    centerEl.addEventListener('scroll', onCenterScroll, { passive: true });
    onCenterScroll();

    for (const pane of panes) {
      if (pane === center) continue;
      const el = pane.elementRef.nativeElement;
      const onWheel = (e: WheelEvent): void => {
        e.preventDefault();
        center.scrollToOffset(
          center.measureScrollOffset('top') + e.deltaY,
          'auto',
        );
      };
      el.addEventListener('wheel', onWheel, { passive: false });
      this.destroyRef.onDestroy(() => el.removeEventListener('wheel', onWheel));
    }

    const frame = this.tableFrame.nativeElement;
    this.frameObserver = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? frame.clientWidth;
      this.containerWidth.set(Math.floor(width));
      queueMicrotask(() => onCenterScroll());
    });
    this.frameObserver.observe(frame);
    this.containerWidth.set(Math.floor(frame.clientWidth));

    // A frozen pane's content can grow after the center already scrolled into
    // the new rows; its scrollTop was clamped then, so re-sync once it grows.
    const spacerObserver = new ResizeObserver(() => onCenterScroll());
    for (const pane of panes) {
      if (pane === center) continue;
      const spacer = pane.elementRef.nativeElement.querySelector(
        '.cdk-virtual-scroll-spacer',
      );
      if (spacer) {
        spacerObserver.observe(spacer);
      }
    }

    this.destroyRef.onDestroy(() => {
      centerEl.removeEventListener('scroll', onCenterScroll);
      rangeSub.unsubscribe();
      spacerObserver.disconnect();
      this.frameObserver?.disconnect();
      this.measurer.destroy();
      this.onPointerUp();
    });
  }

  /**
   * Scroll so the row at `index` is at the top of the table body. With
   * {@link autoSize}, it scrolls to the estimated offset and re-scrolls once
   * after the rows around it are measured.
   */
  scrollToIndex(index: number, behavior: ScrollBehavior = 'auto'): void {
    if (this.autoSize() && this.centerSizing) {
      this.centerSizing.scrollStrategy.scrollToIndex(index, behavior, true);
      return;
    }
    this.centerVp?.scrollToIndex(index, behavior);
  }

  /** {@link autoSize}: forget every measured row height (rendered rows are re-measured). */
  invalidateSizes(): void {
    this.measurer.invalidateAll();
  }

  /** {@link autoSize}: forget one row's measured height (its `trackBy` key). */
  invalidateSize(key: RowId): void {
    this.measurer.invalidate(key);
  }

  /** Measurement key for a row's cells, or null when not measured. */
  measureKey(row: T | null, index: number): RowId | null {
    return this.autoSize() && row ? this.dataSource().trackByIndex(index, row) : null;
  }

  /** Sideways wheel over the loading / no-data layer scrolls the header. */
  onStateWheel(event: WheelEvent): void {
    const delta = event.deltaX || (event.shiftKey ? event.deltaY : 0);
    const center = this.centerVp?.elementRef.nativeElement;
    if (delta && center) {
      center.scrollLeft += delta;
    }
  }

  startResize(key: string, event: PointerEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const meta = this.columnMetas().find((m) => m.key === key);
    if (!meta || !meta.resizable) {
      return;
    }
    // Commit on-screen widths so leftover flex is not redistributed away
    // from siblings while this column grows.
    const live = this.liveWidths();
    this.baseWidths.set({ ...live });
    const current = live[key] ?? meta.width;
    this.resizeSession = {
      key,
      startX: event.clientX,
      startWidth: current,
      minWidth: meta.minWidth,
      maxWidth: meta.maxWidth,
    };
    this.resizingKey.set(key);
    document.body.classList.add('gnx-col-resizing');
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
  }

  /** Dedicated sort-icon click (not the whole header). */
  onSortIconClick(col: ColumnView<T>, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    if (!col.sortable) {
      return;
    }

    const current = this.activeSorts();
    const { sorts, prevValue, newValue } = nextSorts(
      current,
      col.key,
      this.resolvedSortType(),
    );
    const sortEvent = buildSortEvent(col, prevValue, newValue, sorts);

    if (!this.externalSorting()) {
      this.internalSorts.set(sorts);
    }

    // Always emit (ngx-datatable style) — external hosts apply via applySorts
    this.sort.emit(sortEvent);
    this.sortChange()(sortEvent);
  }

  sortDirection(colKey: string): SortDirection | null {
    return dirForProp(this.activeSorts(), colKey);
  }

  /** 1-based multi-sort priority, or null */
  sortOrder(colKey: string): number | null {
    const sorts = this.activeSorts();
    if (this.resolvedSortType() !== SortType.multi || sorts.length < 2) {
      return null;
    }
    return orderForProp(sorts, colKey);
  }

  isSelected(row: T): boolean {
    return this.selection()?.isSelected(row) ?? false;
  }

  isRowHovered(index: number): boolean {
    return this.hoveredRowIndex() === index;
  }

  onRowPointerEnter(index: number): void {
    this.hoveredRowIndex.set(index);
  }

  onPanesPointerLeave(): void {
    this.hoveredRowIndex.set(null);
  }

  onHeaderCheckboxClick(event: Event): void {
    event.stopPropagation();
    this.selectAllRows();
  }

  /** `true` selects all, `false` clears, no argument toggles. */
  selectAllRows(checked?: boolean): void {
    const sel = this.selection();
    if (!sel || !this.showHeaderSelectAll()) {
      return;
    }
    const items = this.displayItems();
    if (checked === undefined) {
      sel.toggleSelectAll(items);
    } else if (checked) {
      sel.selectAll(items);
    } else {
      sel.clear();
    }
  }

  onRowCheckboxClick(row: T, index: number, event?: Event): void {
    event?.stopPropagation();
    const sel = this.selection();
    if (!sel) {
      return;
    }
    const keys = event as Partial<MouseEvent> | undefined;
    sel.handleCheckboxClick(row, this.displayItems(), index, {
      shiftKey: !!keys?.shiftKey,
      metaOrCtrl: !!(keys?.metaKey || keys?.ctrlKey),
    }, this.resolvedSelectionType());
  }

  /** Context for {@link VirtualCheckboxHeaderDef} outlets. */
  checkboxHeaderContext(): VirtualCheckboxHeaderContext {
    const state = this.headerSelectState();
    return {
      $implicit: state === 'all',
      allRowsSelected: state === 'all',
      indeterminate: state === 'some',
      state,
      selectedCount: this.selection()?.count() ?? 0,
      selectFn: this.selectAllFn,
    };
  }

  /** Context for {@link VirtualCheckboxCellDef} outlets. */
  checkboxCellContext(row: T, index: number): VirtualCheckboxCellContext<T> {
    return {
      $implicit: row,
      row,
      index,
      isSelected: this.isSelected(row),
      onCheckboxChangeFn: (event?: Event) =>
        this.onRowCheckboxClick(row, index, event),
    };
  }

  private readonly selectAllFn = (checked?: boolean): void =>
    this.selectAllRows(checked);

  onRowClick(row: T, index: number, event: MouseEvent): void {
    const sel = this.selection();
    if (!sel) {
      return;
    }
    if (
      (event.target as HTMLElement).closest(
        'button, a, input, .sort-btn, .col-resizer, .row-check, .check-slot',
      )
    ) {
      return;
    }

    if (event.shiftKey) {
      event.preventDefault();
    }

    const mods = {
      shiftKey: event.shiftKey,
      metaOrCtrl: event.metaKey || event.ctrlKey,
    };
    const type = this.resolvedSelectionType();

    // Checkbox column: plain click toggles (add or remove) in multi;
    // single mode selects / clears. Shift / Ctrl|Cmd use handleClick.
    if (this.showCheckboxColumn() && !mods.shiftKey && !mods.metaOrCtrl) {
      sel.handleCheckboxClick(row, this.displayItems(), index, mods, type);
      return;
    }

    sel.handleClick(row, this.displayItems(), index, mods, type);
  }

  onTableKeydown(event: KeyboardEvent): void {
    const sel = this.selection();
    if (!sel) {
      return;
    }
    const metaOrCtrl = event.metaKey || event.ctrlKey;
    if (
      metaOrCtrl &&
      (event.key === 'a' || event.key === 'A') &&
      this.resolvedSelectionType() === SelectionType.multi
    ) {
      event.preventDefault();
      sel.selectAll(this.displayItems());
    }
    if (event.key === 'Escape') {
      sel.clear();
    }
  }

  cellText(row: T, col: ColumnDef<T> | ColumnView<T>): string {
    const value = this.cellValue(row, col);
    if (value == null) {
      return '';
    }
    if (value instanceof Date) {
      return value.toLocaleDateString();
    }
    return String(value);
  }

  /** Raw cell value for templates (ngx `let-value`). */
  cellValue(row: T, col: ColumnDef<T> | ColumnView<T>): unknown {
    return col.valueAccessor
      ? col.valueAccessor(row)
      : (row as Record<string, unknown>)[col.key];
  }

  /** Context object for {@link VirtualCellDef} outlets. */
  cellContext(
    row: T,
    col: ColumnView<T>,
    index: number,
  ): VirtualCellContext<T> {
    return {
      $implicit: row,
      row,
      value: this.cellValue(row, col),
      column: col,
      index,
    };
  }

  /** Projected skeleton for a column, or null for the built-in bar. */
  skeletonFor(col: ColumnView<T>): VirtualSkeletonDef<T>['templateRef'] | null {
    const { byColumn, fallback } = this.skeletonTemplates();
    return byColumn.get(col.key) ?? fallback;
  }

  skeletonContext(col: ColumnView<T>, index: number): VirtualSkeletonContext<T> {
    return { $implicit: index, index, column: col };
  }

  headerContext(col: ColumnView<T>): VirtualHeaderContext<T> {
    return { $implicit: col, column: col };
  }

  /**
   * Drive header X from body scroll via transform (avoids scrollLeft clamping
   * / scrollbar-gutter mismatch between header and viewport).
   */
  private syncCenterHeaderX(scrollLeft: number): void {
    const header = this.centerHeader?.nativeElement;
    const inner = this.centerHeaderInner?.nativeElement;
    const viewport = this.centerVp?.elementRef.nativeElement;
    if (!header || !inner || !viewport) {
      return;
    }
    const scrollbar = Math.max(0, viewport.offsetWidth - viewport.clientWidth);
    header.style.paddingRight = scrollbar ? `${scrollbar}px` : '';
    inner.style.transform =
      scrollLeft === 0 ? '' : `translate3d(${-scrollLeft}px, 0, 0)`;
    this.syncFrozenPaneInsets(viewport);
  }

  /**
   * The center pane's horizontal scrollbar shrinks its client height, so it
   * can scroll further than the frozen panes. Inset frozen panes by the same
   * amount so every pane shares one max scroll offset.
   */
  private syncFrozenPaneInsets(center: HTMLElement): void {
    const inset = Math.max(0, center.offsetHeight - center.clientHeight);
    this.hScrollbarPx.set(inset);
    const margin = inset ? `${inset}px` : '';
    for (const pane of this.viewports ?? []) {
      const el = pane.elementRef.nativeElement;
      if (el === center || el.style.marginBottom === margin) {
        continue;
      }
      el.style.marginBottom = margin;
      pane.checkViewportSize();
    }
  }

  private ensureBaseWidths(
    metas: ReturnType<DesktopVirtualTableComponent<T>['columnMetas']>,
  ): Record<string, number> {
    const current = this.baseWidths();
    if (metas.every((m) => current[m.key] != null)) {
      return current;
    }
    const next = { ...current };
    for (const m of metas) {
      if (next[m.key] == null) {
        next[m.key] = m.width;
      }
    }
    return next;
  }
}
