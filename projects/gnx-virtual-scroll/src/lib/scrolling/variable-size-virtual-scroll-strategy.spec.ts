import { ListRange } from '@angular/cdk/collections';
import { CdkVirtualScrollViewport } from '@angular/cdk/scrolling';
import { VariableSizeVirtualScrollStrategy } from './variable-size-virtual-scroll-strategy';

function fakeViewport(count: number, size = 500) {
  const state = { scroll: 0, total: 0, range: { start: 0, end: 0 } as ListRange };
  const viewport = {
    elementRef: { nativeElement: document.createElement('div') },
    measureScrollOffset: () => state.scroll,
    scrollToOffset: vi.fn((offset: number) => {
      state.scroll = Math.max(0, Math.min(offset, state.total - size));
    }),
    getViewportSize: () => size,
    getDataLength: () => count,
    getRenderedRange: () => state.range,
    setRenderedRange: (range: ListRange) => (state.range = range),
    setRenderedContentOffset: vi.fn(),
    getOffsetToRenderedContentStart: () => 0,
    setTotalContentSize: (total: number) => (state.total = total),
  };
  return { viewport, state, cdk: viewport as unknown as CdkVirtualScrollViewport };
}

function sizes(count: number, px: number, overrides: Record<number, number> = {}): number[] {
  return Array.from({ length: count }, (_, i) => overrides[i] ?? px);
}

describe('VariableSizeVirtualScrollStrategy', () => {
  function setup(autoSize = true) {
    const strategy = new VariableSizeVirtualScrollStrategy();
    strategy.autoSize = autoSize;
    const { viewport, state, cdk } = fakeViewport(100);
    strategy.setBuffer(200, 400);
    strategy.setItemSizes(sizes(100, 100));
    strategy.attach(cdk);
    return { strategy, viewport, state };
  }

  it('keeps the first visible item in place when items above it change size', () => {
    const { strategy, viewport, state } = setup();
    state.scroll = 5020; // 20px into item 50
    strategy.setItemSizes(sizes(100, 100, { 3: 60, 7: 150 }));
    expect(viewport.scrollToOffset).toHaveBeenLastCalledWith(5030);
  });

  it('does not touch the scroll offset for changes below the anchor', () => {
    const { strategy, viewport, state } = setup();
    state.scroll = 5020;
    strategy.setItemSizes(sizes(100, 100, { 51: 300 }));
    expect(viewport.scrollToOffset).not.toHaveBeenCalled();
  });

  it('skips corrections under 1px', () => {
    const { strategy, viewport, state } = setup();
    state.scroll = 5020;
    strategy.setItemSizes(sizes(100, 100, { 3: 99.5 }));
    expect(viewport.scrollToOffset).not.toHaveBeenCalled();
  });

  it('re-scrolls a settling scrollToIndex once its rows are measured', () => {
    const { strategy, viewport, state } = setup();
    strategy.scrollToIndex(60, 'auto', true);
    expect(state.scroll).toBe(6000);

    // Items above 60 turn out smaller than the estimate
    strategy.setItemSizes(sizes(100, 100, { 55: 40, 56: 40 }));
    expect(state.scroll).toBe(5880);
    expect(strategy.offsetOf(60)).toBe(5880);

    // Settled: later changes use the normal anchor (item 60 stays put)
    viewport.scrollToOffset.mockClear();
    strategy.setItemSizes(sizes(100, 100, { 55: 40, 56: 40, 10: 50 }));
    expect(state.scroll).toBe(5830);
    expect(strategy.offsetOf(60)).toBe(5830);
  });

  it('drops the settle when the user scrolls away first', () => {
    const { strategy, state } = setup();
    strategy.scrollToIndex(60, 'auto', true);
    state.scroll = 3000;
    strategy.onContentScrolled();
    strategy.setItemSizes(sizes(100, 100, { 55: 40 }));
    expect(state.scroll).toBe(3000);
  });

  it('positions content at exact offsets only in auto size mode', () => {
    const auto = setup(true);
    auto.state.scroll = 2000;
    auto.strategy.setItemSizes(sizes(100, 100.3));
    const autoOffsets = auto.viewport.setRenderedContentOffset.mock.calls.map(([px]) => px);
    expect(autoOffsets.some((px) => !Number.isInteger(px))).toBe(true);

    const fixed = setup(false);
    fixed.state.scroll = 2000;
    fixed.strategy.setItemSizes(sizes(100, 100.3));
    const fixedOffsets = fixed.viewport.setRenderedContentOffset.mock.calls.map(([px]) => px);
    expect(fixedOffsets.every((px) => Number.isInteger(px))).toBe(true);
  });
});
