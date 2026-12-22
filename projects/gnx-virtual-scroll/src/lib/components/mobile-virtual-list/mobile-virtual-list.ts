import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  ViewChild,
  computed,
  contentChild,
  effect,
  NgZone,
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
import { VirtualItemDef } from '../../directives/virtual-item.directive';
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
  RowId,
  SortDirection,
  SortEvent,
  SortPropDir,
  VirtualItemSizeFn,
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
import {
  buildSortEvent,
  dirForProp,
  normalizeSortDir,
  sortItemsInternal,
} from '../../utils/sort';

const DEFAULT_ITEM_SIZE = 156;

@Component({
  selector: 'gnx-mobile-virtual-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScrollingModule,
    VariableSizeVirtualScroll,
    MeasureSlot,
    DecimalPipe,
    NgTemplateOutlet,
  ],
  templateUrl: './mobile-virtual-list.html',
  styleUrl: './mobile-virtual-list.scss',
  host: {
    '[class.mobile-list--fit]': 'fitToContent()',
    '[class.mobile-list--fitted]': 'isFitted()',
    '[style.height]': 'hostHeightStyle()',
    '[style.max-height]': 'fitToContent() ? "100%" : null',
  },
})
export class MobileVirtualListComponent<T> implements AfterViewInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly hostEl = inject(ElementRef<HTMLElement>);
  private readonly ngZone = inject(NgZone);

  readonly dataSource = input.required<VirtualDataSource<T>>();
  /**
   * Item height in px (including the gap below each card).
   * - number — every item has the same height
   * - function — per-item height, `(item, index) => px`; `item` is null while
   *   a row is still loading. Signals read inside the function are tracked,
   *   so heights update when they change (e.g. expand / collapse).
   *
   * With {@link autoSize} this is only the estimate for rows that have not
   * been rendered (measured) yet.
   */
  readonly itemSize = input<number | VirtualItemSizeFn<T>>(DEFAULT_ITEM_SIZE);
  /**
   * Measure rendered rows: each row is exactly as tall as its item template
   * (include the gap between cards in the template). Unmeasured rows use
   * {@link itemSize} as an estimate.
   */
  readonly autoSize = input(false);
  readonly title = input('Mobile Virtual List');
  readonly ariaLabel = input('Virtual list');
  /**
   * When true (default), viewport height is min(available, sum of item heights)
   * so short lists do not leave empty space under the last row.
   * Tall lists still fill the parent and scroll.
   */
  readonly fitToContent = input(true);
  /** Hide the built-in title/meta header (for embedding in host cards). */
  readonly showMeta = input(true);

  /**
   * Columns available for sorting (same shape as the desktop table's columns).
   * `sortable` columns appear in the sort bar; `valueAccessor` is used for
   * internal sorting.
   */
  readonly sortColumns = input<ColumnDef<T>[]>([]);
  /** Show the built-in "Sort by" bar when there are sortable columns. */
  readonly showSortBar = input(true);
  /**
   * Same as the desktop table:
   * - `false` (internal): sort the loaded items in the list
   * - `true` (external): host/API sorts from {@link sort} / {@link sortChange}
   */
  readonly externalSorting = input(true);
  /** Fired on every sort change (internal and external). */
  readonly sort = output<SortEvent<T>>();
  /** Optional callback (same payload as {@link sort}). */
  readonly sortChange = input<(event: SortEvent<T>) => void>(() => undefined);

  /** Default loading text when no `gnxVirtualLoading` template is projected. */
  readonly loadingMessage = input('Loading…');
  /** Default no-data text when no `gnxVirtualNoData` template is projected. */
  readonly noDataMessage = input('No data to display');
  /**
   * Skeleton cards shown while loading: instead of the spinner while the
   * first page loads (a `gnxVirtualLoading` template still wins), and
   * appended while the next infinite / cursor page loads. 0 turns it off.
   */
  readonly skeletonCount = input(0);

  readonly itemDef = contentChild.required(VirtualItemDef);
  readonly loadingDef = contentChild(VirtualLoadingDef);
  readonly noDataDef = contentChild(VirtualNoDataDef);
  readonly skeletonDef = contentChild(VirtualSkeletonDef);

  @ViewChild(CdkVirtualScrollViewport)
  private viewport!: CdkVirtualScrollViewport;
  @ViewChild(VariableSizeVirtualScroll)
  private sizing?: VariableSizeVirtualScroll;
  @ViewChild('meta') private metaRef?: ElementRef<HTMLElement>;

  /** Measured row heights for {@link autoSize}. */
  readonly measurer = new AutoSizeMeasurer({ zone: this.ngZone });
  private readonly viewportEl = signal<HTMLElement | null>(null);

  private readonly availablePx = signal(0);
  /** Explicit viewport height when fitting; null = CSS flex fill */
  readonly viewportHeightPx = signal<number | null>(null);
  /** Host CSS height */
  readonly hostHeightStyle = signal('100%');
  /** True when content is shorter than parent (no empty fill) */
  readonly isFitted = signal(false);

  /** Client-side sorts when externalSorting=false */
  private readonly internalSorts = signal<SortPropDir[]>([]);

  readonly sortableColumns = computed(() =>
    this.sortColumns().filter((c) => c.sortable),
  );

  readonly showSortControls = computed(
    () => this.showSortBar() && this.sortableColumns().length > 0,
  );

  readonly activeSorts = computed(() =>
    this.externalSorting()
      ? this.dataSource().sorts()
      : this.internalSorts(),
  );

  readonly primarySort = computed(
    (): SortPropDir | null => this.activeSorts()[0] ?? null,
  );

  /** Items bound to CDK — internally sorted when externalSorting=false */
  readonly displayItems = computed(() => {
    const items = this.dataSource().items();
    if (this.externalSorting()) {
      return items;
    }
    const sorts = this.internalSorts();
    if (!sorts.length) {
      return items;
    }
    return sortItemsInternal(items, sorts, this.sortColumns());
  });

  readonly viewState = computed(() => this.dataSource().viewState());

  /** Items bound to CDK: display items plus skeleton cards. */
  readonly renderItems = computed(() =>
    withSkeletonRows(
      this.displayItems(),
      this.dataSource(),
      this.skeletonCount(),
      !this.loadingDef(),
    ),
  );

  readonly itemCount = computed(() => this.renderItems().length);

  /** Context for the loading / no-data block; null while items (or skeletons) show. */
  readonly stateContext = computed((): VirtualStateContext | null => {
    const state = this.viewState();
    if (state === 'ready' || this.itemCount() > 0) {
      return null;
    }
    return buildStateContext(this.dataSource(), state);
  });

  /** Resolved height per rendered item index. */
  readonly itemSizes = computed(() => {
    if (!this.autoSize()) {
      return resolveItemSizes(this.renderItems(), this.itemSize());
    }
    this.measurer.version();
    return resolveMeasuredSizes(
      this.renderItems(),
      this.itemSize(),
      this.dataSource().trackByIndex,
      this.measurer,
    );
  });

  readonly contentHeightPx = computed(() => totalItemSize(this.itemSizes()));

  /** Typical item height, used to size the render buffers. */
  readonly bufferBasePx = computed(() => {
    const size = this.itemSize();
    if (typeof size === 'number' && !this.autoSize()) {
      return size;
    }
    const count = this.itemCount();
    if (count) {
      return this.autoSize()
        ? Math.round(this.contentHeightPx() / count)
        : this.contentHeightPx() / count;
    }
    return typeof size === 'number' ? size : DEFAULT_ITEM_SIZE;
  });

  readonly itemSizeLabel = computed(() => {
    if (this.autoSize()) {
      return 'auto';
    }
    const size = this.itemSize();
    return typeof size === 'number' ? `${size}px` : 'variable';
  });

  /** Rows with a measured height ({@link autoSize}). */
  readonly measuredCount = computed(() => {
    this.measurer.version();
    return this.autoSize() ? this.measurer.count : 0;
  });

  private readonly initEffect = effect(() => {
    void this.dataSource().init();
  });

  /** Re-measure when the viewport width changes (text rewraps). */
  private readonly autoSizeEffect = effect(() => {
    const auto = this.autoSize();
    const el = this.viewportEl();
    if (!el) {
      return;
    }
    if (auto) {
      this.measurer.watchWidth(el);
    } else {
      this.measurer.unwatchWidth(el);
      if (this.measurer.count) {
        this.measurer.invalidateAll();
      }
    }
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

  /** Meta header and/or sort bar above the viewport. */
  readonly hasTopBlock = computed(() => this.showMeta() || this.showSortControls());

  private readonly fitEffect = effect(() => {
    void this.fitToContent();
    void this.contentHeightPx();
    void this.itemCount();
    void this.availablePx();
    void this.hasTopBlock();
    queueMicrotask(() => this.applyFitHeight());
  });

  private metaBlockPx(): number {
    if (!this.hasTopBlock()) {
      return 0;
    }
    return this.metaRef?.nativeElement.offsetHeight ?? 0;
  }

  private shellGapPx(): number {
    return this.hasTopBlock() ? 12 : 0;
  }

  private applyFitHeight(): void {
    if (!this.fitToContent()) {
      this.viewportHeightPx.set(null);
      this.hostHeightStyle.set('100%');
      this.isFitted.set(false);
      queueMicrotask(() => this.viewport?.checkViewportSize());
      return;
    }

    const content = this.contentHeightPx();
    const available = this.availablePx();
    const meta = this.metaBlockPx();
    const gap = this.shellGapPx();
    const chrome = meta + gap;

    if (available <= 0) {
      // Parent not measured yet (or has no height) — size to content so we
      // don't paint a huge empty viewport, but never taller than the window,
      // otherwise every row would render.
      const windowPx =
        this.hostEl.nativeElement.ownerDocument.defaultView?.innerHeight ?? 600;
      this.viewportHeightPx.set(Math.min(content, windowPx));
      this.hostHeightStyle.set('auto');
      this.isFitted.set(true);
      queueMicrotask(() => this.viewport?.checkViewportSize());
      return;
    }

    const listBudget = Math.max(0, available - chrome);
    const fitted = content <= listBudget;
    const viewportH = fitted ? content : listBudget;

    this.viewportHeightPx.set(viewportH);
    this.isFitted.set(fitted);
    // Shrink host when fitted so outer cards collapse; fill parent when scrolling
    this.hostHeightStyle.set(fitted ? 'auto' : '100%');
    queueMicrotask(() => this.viewport?.checkViewportSize());
  }

  private measureAvailable(): void {
    const host = this.hostEl.nativeElement;
    const parent = host.parentElement;
    const h = parent?.clientHeight || host.clientHeight;
    this.availablePx.set(Math.floor(h));
  }

  /**
   * Scroll so the item at `index` is at the top of the viewport. With
   * {@link autoSize}, it scrolls to the estimated offset and re-scrolls once
   * after the rows around it are measured.
   */
  scrollToIndex(index: number, behavior: ScrollBehavior = 'auto'): void {
    if (this.autoSize() && this.sizing) {
      this.sizing.scrollStrategy.scrollToIndex(index, behavior, true);
      return;
    }
    this.viewport?.scrollToIndex(index, behavior);
  }

  /** {@link autoSize}: forget every measured height (rendered rows are re-measured). */
  invalidateSizes(): void {
    this.measurer.invalidateAll();
  }

  /** {@link autoSize}: forget one row's measured height (its `trackBy` key). */
  invalidateSize(key: RowId): void {
    this.measurer.invalidate(key);
  }

  /**
   * Sort by one column, or clear sorting with `null`.
   * Internal mode sorts the loaded items; both modes emit {@link sort}.
   */
  sortBy(
    prop: string | null,
    dir: SortDirection | `${SortDirection}` = SortDirection.asc,
  ): void {
    const current = this.activeSorts();
    const key = prop ?? current[0]?.prop;
    if (!key) {
      return;
    }
    const sorts: SortPropDir[] = prop
      ? [{ prop, dir: normalizeSortDir(dir) }]
      : [];
    const prevValue = dirForProp(current, key) ?? undefined;
    const newValue = prop ? normalizeSortDir(dir) : undefined;
    if (current.length === sorts.length && prevValue === newValue) {
      return;
    }

    const column =
      this.sortColumns().find((c) => c.key === key) ??
      ({ key, header: key, width: 0 } satisfies ColumnDef<T>);
    const event = buildSortEvent(column, prevValue, newValue, sorts);

    if (!this.externalSorting()) {
      this.internalSorts.set(sorts);
    }
    this.sort.emit(event);
    this.sortChange()(event);
  }

  /** Flip the primary sort between ascending and descending. */
  toggleSortDirection(): void {
    const primary = this.primarySort();
    if (!primary) {
      return;
    }
    const desc = normalizeSortDir(primary.dir) === SortDirection.desc;
    this.sortBy(primary.prop, desc ? SortDirection.asc : SortDirection.desc);
  }

  onSortSelect(prop: string): void {
    const dir = this.primarySort()?.dir ?? SortDirection.asc;
    this.sortBy(prop || null, dir);
  }

  isDescending(): boolean {
    const primary = this.primarySort();
    return primary != null && normalizeSortDir(primary.dir) === SortDirection.desc;
  }

  private notifyRange(range: ListRange): void {
    this.ngZone.run(() =>
      this.dataSource().onViewportRange(range.start, range.end),
    );
  }

  ngAfterViewInit(): void {
    const rangeSub = this.viewport.renderedRangeStream.subscribe((range) =>
      this.notifyRange(range),
    );
    this.notifyRange(this.viewport.getRenderedRange());
    this.viewportEl.set(this.viewport.elementRef.nativeElement);

    this.measureAvailable();
    this.applyFitHeight();

    const ro = new ResizeObserver(() => {
      this.measureAvailable();
      this.applyFitHeight();
    });
    const parent = this.hostEl.nativeElement.parentElement;
    if (parent) {
      ro.observe(parent);
    }
    ro.observe(this.hostEl.nativeElement);
    if (this.metaRef?.nativeElement) {
      ro.observe(this.metaRef.nativeElement);
    }

    this.destroyRef.onDestroy(() => {
      rangeSub.unsubscribe();
      ro.disconnect();
      this.measurer.destroy();
    });
  }
}
