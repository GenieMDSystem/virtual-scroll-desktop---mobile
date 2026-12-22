import { AutoSizeMeasurer, resolveMeasuredSizes } from './auto-size-measurer';
import { VirtualDataSource } from '../data-source/virtual-data-source';

class FakeObserver {
  readonly observed = new Set<Element>();
  readonly calls: string[] = [];

  constructor(private readonly callback: ResizeObserverCallback) {}

  observe(element: Element): void {
    this.observed.add(element);
    this.calls.push(`observe:${element.id}`);
  }

  unobserve(element: Element): void {
    this.observed.delete(element);
    this.calls.push(`unobserve:${element.id}`);
  }

  disconnect(): void {
    this.observed.clear();
  }

  /** Deliver one observer callback, like the browser does after layout. */
  report(...entries: [Element, number][]): void {
    this.callback(
      entries.map(([target, px]) => ({
        target,
        borderBoxSize: [{ blockSize: px, inlineSize: px }],
        contentBoxSize: [{ blockSize: px, inlineSize: px }],
        devicePixelContentBoxSize: [],
        contentRect: { width: px, height: px } as DOMRectReadOnly,
      })),
      this as unknown as ResizeObserver,
    );
  }
}

function setup() {
  let observer: FakeObserver | null = null;
  const frames: (() => void)[] = [];
  const measurer = new AutoSizeMeasurer({
    createObserver: (callback) => {
      observer = new FakeObserver(callback);
      return observer as unknown as ResizeObserver;
    },
    requestFrame: (callback) => frames.push(callback),
    cancelFrame: (handle) => {
      frames[handle - 1] = () => {};
    },
  });
  return {
    measurer,
    observer: () => observer!,
    pendingFrames: () => frames.length,
    /** Run every frame callback queued so far (and the ones they queue). */
    tick(times = 1) {
      for (let i = 0; i < times; i++) {
        const queued = frames.splice(0);
        queued.forEach((run) => run());
      }
    },
  };
}

function element(id: string): HTMLElement {
  const el = document.createElement('div');
  el.id = id;
  return el;
}

describe('AutoSizeMeasurer', () => {
  it('batches every measurement of a frame into one version bump', () => {
    const { measurer, observer, tick, pendingFrames } = setup();
    const [a, b, c] = [element('a'), element('b'), element('c')];
    measurer.observe(a, 'a');
    measurer.observe(b, 'b');
    measurer.observe(c, 'c');

    observer().report([a, 120]);
    observer().report([b, 80], [c, 64]);
    expect(pendingFrames()).toBe(1);
    expect(measurer.version()).toBe(0);
    expect(measurer.get('a')).toBeUndefined();

    tick();
    expect(measurer.version()).toBe(1);
    expect([measurer.get('a'), measurer.get('b'), measurer.get('c')]).toEqual([120, 80, 64]);
    expect(measurer.count).toBe(3);
  });

  it('ignores zero heights and changes under 1px', () => {
    const { measurer, observer, tick } = setup();
    const a = element('a');
    measurer.observe(a, 'a');
    observer().report([a, 100]);
    tick();
    expect(measurer.version()).toBe(1);

    observer().report([a, 100.5]);
    tick();
    observer().report([a, 0]);
    tick();
    expect(measurer.version()).toBe(1);
    expect(measurer.get('a')).toBe(100);

    observer().report([a, 101]);
    tick();
    expect(measurer.version()).toBe(2);
    expect(measurer.get('a')).toBe(101);
  });

  it('keeps sub-pixel precision at 1/64px', () => {
    const { measurer, observer, tick } = setup();
    const a = element('a');
    measurer.observe(a, 'a');
    observer().report([a, 161.81251]);
    tick();
    expect(measurer.get('a')).toBe(161.8125);
  });

  it('applies the adjust hook and keeps the tallest part of a row', () => {
    let observer: FakeObserver | null = null;
    const frames: (() => void)[] = [];
    const measurer = new AutoSizeMeasurer({
      adjust: (_el, px) => px + 1,
      createObserver: (callback) => (observer = new FakeObserver(callback)) as unknown as ResizeObserver,
      requestFrame: (callback) => frames.push(callback),
    });
    const [name, notes] = [element('name'), element('notes')];
    measurer.observe(name, 'row-1', 'name');
    measurer.observe(notes, 'row-1', 'notes');
    observer!.report([name, 40], [notes, 90]);
    frames.splice(0).forEach((run) => run());
    expect(measurer.get('row-1')).toBe(91);

    observer!.report([notes, 30]);
    frames.splice(0).forEach((run) => run());
    expect(measurer.get('row-1')).toBe(41);
  });

  describe('recycled views', () => {
    it('re-observes an element that starts showing another row', () => {
      const { measurer, observer, tick } = setup();
      const slot = element('slot');
      measurer.observe(slot, 'a');
      observer().report([slot, 120]);
      tick();

      observer().calls.length = 0;
      measurer.observe(slot, 'b');
      expect(observer().calls).toEqual(['unobserve:slot', 'observe:slot']);

      observer().report([slot, 80]);
      tick();
      expect(measurer.get('b')).toBe(80);
      expect(measurer.get('a')).toBe(120);
    });

    it('does not re-observe when the key is unchanged', () => {
      const { measurer, observer } = setup();
      const slot = element('slot');
      measurer.observe(slot, 'a');
      observer().calls.length = 0;
      measurer.observe(slot, 'a');
      expect(observer().calls).toEqual([]);
    });

    it('credits a measurement to the row shown when it was taken', () => {
      const { measurer, observer, tick } = setup();
      const slot = element('slot');
      measurer.observe(slot, 'a');
      observer().report([slot, 120]);
      measurer.observe(slot, 'b');
      tick();
      expect(measurer.get('a')).toBe(120);
      expect(measurer.get('b')).toBeUndefined();
    });

    it('keeps cached sizes after unobserve', () => {
      const { measurer, observer, tick } = setup();
      const slot = element('slot');
      measurer.observe(slot, 'a');
      observer().report([slot, 120]);
      tick();
      measurer.unobserve(slot);
      expect(observer().observed.has(slot)).toBe(false);
      observer().report([slot, 50]);
      tick();
      expect(measurer.get('a')).toBe(120);
    });
  });

  describe('invalidation', () => {
    it('clears every size when the watched width changes', () => {
      const { measurer, observer, tick } = setup();
      const viewport = element('viewport');
      const row = element('row');
      measurer.watchWidth(viewport);
      measurer.observe(row, 'a');
      observer().report([viewport, 390], [row, 120]);
      tick();
      expect(measurer.get('a')).toBe(120);

      // Same rounded width: nothing to do
      observer().report([viewport, 390.3]);
      tick(2);
      expect(measurer.get('a')).toBe(120);

      observer().calls.length = 0;
      observer().report([viewport, 360]);
      expect(observer().calls).toContain('observe:row');
      // The rendered row reports again before the clear is applied
      observer().report([row, 150]);
      tick(2);
      expect(measurer.get('a')).toBe(150);
      expect(measurer.count).toBe(1);
    });

    it('ignores a zero width (hidden viewport)', () => {
      const { measurer, observer, tick } = setup();
      const viewport = element('viewport');
      const row = element('row');
      measurer.watchWidth(viewport);
      measurer.observe(row, 'a');
      observer().report([viewport, 390], [row, 120]);
      tick();
      observer().report([viewport, 0]);
      tick(2);
      observer().report([viewport, 390]);
      tick(2);
      expect(measurer.get('a')).toBe(120);
    });

    it('invalidate(key) forgets one row only', () => {
      const { measurer, observer, tick } = setup();
      const [a, b] = [element('a'), element('b')];
      measurer.observe(a, 'a');
      measurer.observe(b, 'b');
      observer().report([a, 100], [b, 200]);
      tick();
      const version = measurer.version();

      observer().calls.length = 0;
      measurer.invalidate('a');
      expect(observer().calls).toEqual(['unobserve:a', 'observe:a']);
      tick(2);
      expect(measurer.get('a')).toBeUndefined();
      expect(measurer.get('b')).toBe(200);
      expect(measurer.version()).toBe(version + 1);
    });

    it('invalidateAll() forgets everything', () => {
      const { measurer, observer, tick } = setup();
      const a = element('a');
      measurer.observe(a, 'a');
      observer().report([a, 100]);
      tick();
      measurer.invalidateAll();
      tick(2);
      expect(measurer.count).toBe(0);
    });
  });

  it('stops after destroy', () => {
    const { measurer, observer, tick } = setup();
    const a = element('a');
    measurer.observe(a, 'a');
    observer().report([a, 100]);
    measurer.destroy();
    tick();
    expect(measurer.count).toBe(0);
    expect(measurer.version()).toBe(0);
  });
});

describe('resolveMeasuredSizes', () => {
  interface Row {
    id: string;
  }
  const source = VirtualDataSource.fromArray<Row>([], { trackBy: (row) => row.id });
  const keyOf = source.trackByIndex;

  function measured(entries: Record<string, number>) {
    const map = new Map(Object.entries(entries));
    return { get: (key: string | number) => map.get(String(key)), count: map.size };
  }

  it('uses the estimate for every row before anything is measured', () => {
    const rows = [{ id: 'a' }, { id: 'b' }];
    expect(Array.from(resolveMeasuredSizes(rows, 90, keyOf, measured({})))).toEqual([90, 90]);
  });

  it('accepts a per-item estimate function', () => {
    const rows = [{ id: 'a' }, { id: 'b' }];
    const estimate = (row: Row | null, index: number) => (row ? 50 + index : 10);
    expect(Array.from(resolveMeasuredSizes(rows, estimate, keyOf, measured({ b: 300 })))).toEqual([
      50, 300,
    ]);
  });

  it('keys sizes by trackBy, so they follow rows that move', () => {
    const sizes = measured({ a: 120, c: 64 });
    expect(Array.from(resolveMeasuredSizes([{ id: 'a' }, { id: 'b' }, { id: 'c' }], 90, keyOf, sizes))).toEqual([
      120, 90, 64,
    ]);
    expect(Array.from(resolveMeasuredSizes([{ id: 'c' }, { id: 'a' }], 90, keyOf, sizes))).toEqual([
      64, 120,
    ]);
  });

  it('never applies a measured size to a placeholder row', () => {
    const sizes = measured({ 'placeholder-1': 500, a: 120 });
    expect(Array.from(resolveMeasuredSizes([{ id: 'a' }, null], 90, keyOf, sizes))).toEqual([120, 90]);
  });
});
