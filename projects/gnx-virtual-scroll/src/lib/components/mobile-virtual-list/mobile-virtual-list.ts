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
  signal,
} from '@angular/core';
import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { ListRange } from '@angular/cdk/collections';
import {
  CdkVirtualScrollViewport,
  ScrollingModule,
} from '@angular/cdk/scrolling';
import { VirtualDataSource } from '../../data-source/virtual-data-source';
import { VirtualItemDef } from '../../directives/virtual-item.directive';
import { VirtualItemSizeFn } from '../../models/virtual-scroll.models';
import {
  VariableSizeVirtualScroll,
  resolveItemSizes,
  totalItemSize,
} from '../../scrolling/variable-size-virtual-scroll.directive';

const DEFAULT_ITEM_SIZE = 156;

@Component({
  selector: 'gnx-mobile-virtual-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ScrollingModule, VariableSizeVirtualScroll, DecimalPipe, NgTemplateOutlet],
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
   */
  readonly itemSize = input<number | VirtualItemSizeFn<T>>(DEFAULT_ITEM_SIZE);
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

  readonly itemDef = contentChild.required(VirtualItemDef);

  @ViewChild(CdkVirtualScrollViewport)
  private viewport!: CdkVirtualScrollViewport;
  @ViewChild('meta') private metaRef?: ElementRef<HTMLElement>;

  private readonly availablePx = signal(0);
  /** Explicit viewport height when fitting; null = CSS flex fill */
  readonly viewportHeightPx = signal<number | null>(null);
  /** Host CSS height */
  readonly hostHeightStyle = signal('100%');
  /** True when content is shorter than parent (no empty fill) */
  readonly isFitted = signal(false);

  readonly itemCount = computed(() => this.dataSource().items().length);

  /** Resolved height per item index. */
  readonly itemSizes = computed(() =>
    resolveItemSizes(this.dataSource().items(), this.itemSize()),
  );

  readonly contentHeightPx = computed(() => totalItemSize(this.itemSizes()));

  /** Typical item height, used to size the render buffers. */
  readonly bufferBasePx = computed(() => {
    const size = this.itemSize();
    if (typeof size === 'number') {
      return size;
    }
    const count = this.itemCount();
    return count ? this.contentHeightPx() / count : DEFAULT_ITEM_SIZE;
  });

  readonly itemSizeLabel = computed(() => {
    const size = this.itemSize();
    return typeof size === 'number' ? `${size}px` : 'variable';
  });

  private readonly initEffect = effect(() => {
    void this.dataSource().init();
  });

  private readonly fitEffect = effect(() => {
    void this.fitToContent();
    void this.contentHeightPx();
    void this.itemCount();
    void this.availablePx();
    void this.showMeta();
    queueMicrotask(() => this.applyFitHeight());
  });

  private metaBlockPx(): number {
    if (!this.showMeta()) {
      return 0;
    }
    return this.metaRef?.nativeElement.offsetHeight ?? 0;
  }

  private shellGapPx(): number {
    return this.showMeta() ? 12 : 0;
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
      // Parent not measured yet — size to content so we don't paint a huge empty viewport
      this.viewportHeightPx.set(content);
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

  /** Scroll so the item at `index` is at the top of the viewport. */
  scrollToIndex(index: number, behavior: ScrollBehavior = 'auto'): void {
    this.viewport?.scrollToIndex(index, behavior);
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
    });
  }
}
