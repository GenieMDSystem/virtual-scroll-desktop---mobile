export interface DemoNavItem {
  path: string;
  label: string;
  blurb: string;
}

export const DEMO_NAV: DemoNavItem[] = [
  {
    path: 'responsive',
    label: 'Responsive',
    blurb: 'Desktop table ↔ mobile cards by breakpoint',
  },
  {
    path: 'data-loading',
    label: 'Data loading',
    blurb: 'Infinite, offset, cursor, and static strategies',
  },
  {
    path: 'frozen-columns',
    label: 'Frozen columns',
    blurb: 'Pinned left columns with synced panes',
  },
  {
    path: 'column-widths',
    label: 'Column widths',
    blurb: 'standard / flex / force + drag resize',
  },
  {
    path: 'sorting',
    label: 'Sorting',
    blurb: 'Internal vs external · single vs multi',
  },
  {
    path: 'filtering',
    label: 'Filtering',
    blurb: 'Client / remote filter against the data source',
  },
  {
    path: 'selection',
    label: 'Selection',
    blurb: 'Checkbox column, select-all, range select',
  },
  {
    path: 'custom-templates',
    label: 'Custom templates',
    blurb: 'User-defined cell & header templates',
  },
  {
    path: 'custom-checkbox',
    label: 'Custom checkbox',
    blurb: 'Custom header & row checkbox UI',
  },
  {
    path: 'row-heights',
    label: 'Row heights',
    blurb: 'Per-row heights for cards and table, with infinite feed',
  },
  {
    path: 'auto-size',
    label: 'Auto heights',
    blurb: 'Rows measured from their rendered content — no height function',
  },
  {
    path: 'loading-states',
    label: 'Loading & no data',
    blurb: 'Custom loading / empty / error content, header stays visible',
  },
];
