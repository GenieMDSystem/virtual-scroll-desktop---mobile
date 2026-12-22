import { VirtualDataSource } from './virtual-data-source';

interface Row {
  id: number;
  name: string;
}

describe('VirtualDataSource', () => {
  const rows = (n: number): Row[] => Array.from({ length: n }, (_, i) => ({ id: i, name: `row ${i}` }));

  it('keys rows by trackBy and placeholders by index', () => {
    const source = VirtualDataSource.fromArray(rows(3), { trackBy: (row) => `r${row.id}` });
    expect(source.trackByIndex(5, { id: 2, name: '' })).toBe('r2');
    expect(source.trackByIndex(5, null)).toBe('placeholder-5');
  });

  it('counts full resets, not filters or sorts', async () => {
    const source = VirtualDataSource.fromArray(rows(10), { trackBy: (row) => row.id });
    await source.init();
    expect(source.resetCount()).toBe(0);

    source.setFilter('row 1');
    expect(source.resetCount()).toBe(0);

    source.setData(rows(5));
    expect(source.resetCount()).toBe(1);
  });
});
