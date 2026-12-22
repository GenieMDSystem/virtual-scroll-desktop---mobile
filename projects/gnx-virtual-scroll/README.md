# gnx-virtual-scroll

Enterprise Angular CDK virtual scroll library — desktop virtualized table, mobile card list, shared data source, cache, frozen columns, resize, selection, internal/external sorting, and per-row heights.

- **`gnx-desktop-virtual-table`** — three-pane table (frozen left | scrolling center | frozen right) with sort, resize, selection and custom cell/header templates.
- **`gnx-mobile-virtual-list`** — virtualized card list with a custom item template and internal/external sorting.
- **`VirtualDataSource`** — one data source for both components: static array, infinite feed, offset pages or cursor pages, with an LRU page cache.
- **Per-row heights** — fixed or per-row height functions on both components, including infinite feeds.

## Contents

- [Angular support](#angular-support)
- [Install](#install)
- [Quick start](#quick-start)
- [VirtualDataSource](#virtualdatasource)
- [Desktop table — `gnx-desktop-virtual-table`](#desktop-table--gnx-desktop-virtual-table)
- [Mobile list — `gnx-mobile-virtual-list`](#mobile-list--gnx-mobile-virtual-list)
- [Templates](#templates)
- [Columns](#columns)
- [Sorting](#sorting)
- [Selection](#selection)
- [Per-row heights](#per-row-heights)
- [Custom viewports](#custom-viewports)
- [Utilities](#utilities)
- [Types](#types)
- [Styling](#styling)
- [Build and publish](#build-this-package-from-monorepo-root)

## Angular support

| Angular | Supported |
|---|---|
| **19.x** | Yes |
| **20.x** | Yes |
| **21.x** | Yes (this repo’s demo) |

Use a matching `@angular/cdk` major (19 with Angular 19, etc.).

APIs used (signals, `input()` / `output()`, signal queries, `@if` / `@for`) all exist in Angular 19+. All components are standalone and `OnPush`.

## Install

```bash
npm install gnx-virtual-scroll @angular/cdk
```

Peer dependencies: `@angular/core`, `@angular/common`, `@angular/cdk` **>=19 <22**, `rxjs` ^7.8.

### Angular 19 apps

```bash
npm install gnx-virtual-scroll @angular/cdk@^19
```

If you hit Ivy compilation mismatches with a prebuilt `dist` from a newer Angular CLI, build the library in an Angular 19 workspace (or consume the `projects/gnx-virtual-scroll` sources via path mapping).

## Quick start

```ts
import { Component, inject } from '@angular/core';
import {
  ColumnDef,
  DesktopVirtualTableComponent,
  MobileVirtualListComponent,
  SortEvent,
  VirtualCellDef,
  VirtualDataSource,
  VirtualItemDef,
} from 'gnx-virtual-scroll';

interface Patient {
  id: number;
  name: string;
  status: string;
}

@Component({
  selector: 'app-patients',
  imports: [DesktopVirtualTableComponent, MobileVirtualListComponent, VirtualCellDef, VirtualItemDef],
  templateUrl: './patients.html',
  styles: `:host { display: block; height: 600px; }`,
})
export class PatientsComponent {
  private readonly api = inject(PatientApi); // your service

  readonly source = new VirtualDataSource<Patient>({
    strategy: 'infinite',
    pageSize: 50,
    trackBy: (p) => p.id,
    fetchPage: (req) => this.api.getPatients(req), // Promise or Observable of PageResult<Patient>
  });

  readonly columns: ColumnDef<Patient>[] = [
    { key: 'id', header: 'ID', width: 80, frozen: 'left', sortable: true },
    { key: 'name', header: 'Name', width: 220, sortable: true },
    { key: 'status', header: 'Status', width: 140 },
  ];

  onSort(event: SortEvent<Patient>): void {
    this.source.applySorts(event.sorts);
  }
}
```

```html
<!-- Desktop -->
<gnx-desktop-virtual-table
  [dataSource]="source"
  [columns]="columns"
  [externalSorting]="true"
  (sort)="onSort($event)"
>
  <ng-template gnxVirtualCell column="status" let-row>
    <span class="badge">{{ row.status }}</span>
  </ng-template>
</gnx-desktop-virtual-table>

<!-- Mobile -->
<gnx-mobile-virtual-list [dataSource]="source">
  <ng-template gnxVirtualItem let-patient>
    <article class="card">{{ patient.name }} · {{ patient.status }}</article>
  </ng-template>
</gnx-mobile-virtual-list>
```

Both components fill their parent (`height: 100%`), so give the parent a height. They call `dataSource.init()` for you. The same `VirtualDataSource` instance can be shared, for example to switch between table and cards at a breakpoint without reloading data.

## VirtualDataSource

```ts
new VirtualDataSource<T>(config: VirtualDataSourceConfig<T>)
VirtualDataSource.fromArray<T>(data: T[], { trackBy, filterFn?, ... })
```

Provide **either** `data` (everything in memory) **or** `fetchPage` (remote / lazy).

### Config — `VirtualDataSourceConfig<T>`

| Option | Type | Default | Description |
|---|---|---|---|
| `trackBy` | `(item: T) => RowId` | **required** | Stable row id. Used for DOM reuse, selection and `patchById`. |
| `data` | `T[]` | — | Full in-memory dataset (static mode). Rows are still virtualized. |
| `fetchPage` | `VirtualFetchFn<T>` | — | Loads one page; returns `Promise<PageResult<T>>` or `Observable<PageResult<T>>`. |
| `strategy` | `'infinite' \| 'offset' \| 'cursor' \| 'static'` | `'infinite'` (or `'static'` with `data`) | How remote pages are requested. |
| `pageSize` | `number` | `25` | Rows per remote request. |
| `prefetchPages` | `number` | `1` | Offset strategy: pages loaded before and after the visible range. |
| `maxCachedPages` | `number` | `24` | LRU page cache size. |
| `loadMoreThreshold` | `number` | `15` | Infinite / cursor: load the next page when the rendered range is this many rows from the end. |
| `estimatedTotal` | `number` | — | Offset strategy: row count to show (as placeholders) before the first response. |
| `filterFn` | `(item: T, query: string) => boolean` | JSON text match | Static mode filter. |

### Strategies

| Strategy | Request | Behaviour |
|---|---|---|
| `static` | none | All rows in memory; filter and sort run locally. |
| `infinite` | `{ limit, offset }` | Appends pages as you scroll near the end. |
| `cursor` | `{ limit, cursor }` | Appends pages using `PageResult.nextCursor`. |
| `offset` | `{ limit, offset }` | Fixed-length list of `totalCount` rows; pages load for the visible window. Unloaded rows are `null` and render as skeletons. |

Every request also carries `sort` (`SortPropDir[] | null`) and `filter` (`string | undefined`) — see `PageRequest`.

`PageResult<T>`: `{ items: T[]; hasMore: boolean; totalCount?: number; nextCursor?: string | null }`.

### State (read-only signals)

| Signal | Type | Description |
|---|---|---|
| `items` | `Signal<(T \| null)[]>` | Current rows. `null` = not loaded yet (offset). |
| `totalCount` | `Signal<number>` | Known total (or loaded count when unknown). |
| `loadedCount` | `Signal<number>` | Rows loaded so far. |
| `loading` | `Signal<boolean>` | A page request is in flight. |
| `error` | `Signal<string \| null>` | Last load error message. |
| `hasMore` | `Signal<boolean>` | More remote pages are available. |
| `sorts` | `Signal<SortPropDir[]>` | Active sorts; first entry is primary. |
| `filter` | `Signal<string>` | Active filter query. |
| `cacheStats` | `Signal<CacheStats>` | `{ pageCount, maxPages, hits, misses }`. |
| `sort` | `Signal<SortState \| null>` | *Deprecated* — primary sort in legacy shape. |

Getters: `strategy`, `pageSize`, `isStatic`.

### Methods

| Method | Description |
|---|---|
| `init(): Promise<void>` | Load the first page. Called automatically by both components; no-op once initialized. |
| `setData(data: T[])` | Replace the dataset and switch to static mode. |
| `setPageSize(size)` | Change rows per request and reload the remote query. |
| `setFilter(query)` | Apply a filter (trimmed) and reload. |
| `applySorts(sorts: SortPropDir[])` | Replace all sorts and reload. Use with the table's `(sort)` output. |
| `applySort(state)` | Accepts `SortPropDir[]`, `SortPropDir`, legacy `SortState`, or `null`. |
| `setSort(key)` | Cycle one column: asc → desc → none. |
| `clearSort()` | Remove all sorts. |
| `reset(strategy?)` | Clear cache and reload, optionally switching strategy (remote strategies need `fetchPage`). |
| `patchById(id, updater)` | Update one row in place (and in the cache). |
| `onViewportRange(start, end)` | Called by the components with the rendered range; triggers page loads. |
| `loadMore()` / `ensureRange(start, end)` | Manual loading for infinite/cursor and offset respectively. |
| `trackByIndex(index, item)` | `trackBy` for `cdkVirtualFor` that also handles `null` placeholders. |

Page responses that arrive after `reset`, `setData`, `setFilter`, `applySorts` or `setPageSize` are discarded, so switching data or query while a request is in flight never mixes old rows into the new list.

## Desktop table — `gnx-desktop-virtual-table`

`DesktopVirtualTableComponent<T>`

### Inputs

| Input | Type | Default | Description |
|---|---|---|---|
| `dataSource` | `VirtualDataSource<T>` | **required** | Rows to display. |
| `columns` | `ColumnDef<T>[]` | **required** | Column definitions — see [Columns](#columns). |
| `rowHeight` | `number \| VirtualItemSizeFn<T>` | `44` | Fixed row height in px, or `(row, index) => px` — see [Per-row heights](#per-row-heights). |
| `title` | `string` | `'Desktop Virtual Table'` | Heading above the table. |
| `ariaLabel` | `string` | `'Virtual table'` | `aria-label` of the table region. |
| `showDebugInfo` | `boolean` | `true` | Show the metrics line (counts, widths, modes) under the title. |
| `striped` | `boolean` | `false` | Apply the default zebra background to odd rows (`--gnx-row-stripe`). |
| `columnMode` | `ColumnMode \| 'standard' \| 'flex' \| 'force'` | `'force'` | How column widths use the container — see [Columns](#columns). |
| `fitToContainer` | `boolean` | `true` | *Deprecated* — `false` forces `standard`; prefer `columnMode`. |
| `externalSorting` | `boolean` | `true` | `true`: host/API sorts via `(sort)`; `false`: table sorts loaded rows itself. |
| `sortType` | `SortType \| 'single' \| 'multi'` | `'single'` | One sorted column, or stacked multi-column sort. |
| `sortChange` | `(event: SortEvent<T>) => void` | no-op | Callback alternative to the `(sort)` output (same payload). |
| `selection` | `SelectionModel<T> \| null` | `null` | Enables row selection — see [Selection](#selection). |
| `selectionType` | `SelectionType \| 'single' \| 'multi'` | `'multi'` | Single or multiple rows. |
| `checkboxSelection` | `boolean` | `true` | Show a frozen checkbox column (requires `selection`). Header select-all appears in `multi` mode. |
| `checkboxColumnWidth` | `number` | `44` | Checkbox column width in px. |

### Outputs

| Output | Payload | Description |
|---|---|---|
| `sort` | `SortEvent<T>` | Fired on every sort-icon click, in both internal and external mode. |

### Content templates

| Directive | Description |
|---|---|
| `<ng-template gnxVirtualCell column="key">` | Custom cell for a column. |
| `<ng-template gnxVirtualHeader column="key">` | Custom header content for a column. |
| `<ng-template gnxVirtualCheckboxHeader>` | Custom select-all control in the checkbox column header (`multi` only). |
| `<ng-template gnxVirtualCheckboxCell>` | Custom row checkbox in the checkbox column. |

### Public methods

| Method | Description |
|---|---|
| `scrollToIndex(index, behavior = 'auto')` | Scroll the row at `index` to the top of the table body. |

Use `viewChild(DesktopVirtualTableComponent)` to call it.

### Behaviour

- Rows without data (`null`, offset strategy) render skeleton cells.
- Frozen panes scroll vertically with the center pane; mouse-wheel over a frozen pane scrolls the table.
- Columns with `resizable !== false` show a drag handle on the header's right edge.
- With `selection`: Ctrl/Cmd+A selects all (multi) and Escape clears, while the table has focus.
- Loading and error pills appear in the header from `dataSource.loading()` / `dataSource.error()`.

## Mobile list — `gnx-mobile-virtual-list`

`MobileVirtualListComponent<T>`

### Inputs

| Input | Type | Default | Description |
|---|---|---|---|
| `dataSource` | `VirtualDataSource<T>` | **required** | Items to display. |
| `itemSize` | `number \| VirtualItemSizeFn<T>` | `156` | Item height in px **including the gap below each card**, or `(item, index) => px`. |
| `title` | `string` | `'Mobile Virtual List'` | Heading in the built-in meta header. |
| `ariaLabel` | `string` | `'Virtual list'` | `aria-label` of the list. |
| `fitToContent` | `boolean` | `true` | Shrink the viewport to the content height when the list is shorter than its parent. |
| `showMeta` | `boolean` | `true` | Show the built-in title / counts header. |
| `sortColumns` | `ColumnDef<T>[]` | `[]` | Columns available for sorting — the same array you pass to the desktop table works. `sortable` columns appear in the sort bar; `valueAccessor` is used for internal sorting. |
| `showSortBar` | `boolean` | `true` | Show the built-in "Sort by" bar (select + Asc/Desc button) when `sortColumns` has sortable columns. |
| `externalSorting` | `boolean` | `true` | `true`: host/API sorts via `(sort)`; `false`: the list sorts loaded items itself. |
| `sortChange` | `(event: SortEvent<T>) => void` | no-op | Callback alternative to the `(sort)` output (same payload). |

### Outputs

| Output | Payload | Description |
|---|---|---|
| `sort` | `SortEvent<T>` | Fired on every sort change, in both internal and external mode. |

### Content templates

| Directive | Description |
|---|---|
| `<ng-template gnxVirtualItem let-item let-i="index">` | **Required.** Card template for each loaded item. |

Rows that are not loaded yet (offset strategy) render a skeleton instead of your template.

### Public methods

| Method | Description |
|---|---|
| `scrollToIndex(index, behavior = 'auto')` | Scroll the item at `index` to the top of the list. |
| `sortBy(prop \| null, dir = 'asc')` | Sort by one column, or clear with `null`. Emits `(sort)`. |
| `toggleSortDirection()` | Flip the current sort between ascending and descending. |

Read-only signals: `activeSorts`, `primarySort`, `displayItems` (items in display order).

### Host classes

- `mobile-list--fit` — `fitToContent` is on.
- `mobile-list--fitted` — content is shorter than the parent, so the host shrinks to fit.

Give the list's parent a height. If the parent has no height, the viewport is capped at the window height so rows stay virtualized.

## Templates

### `gnxVirtualCell` — `VirtualCellDef`

```html
<ng-template gnxVirtualCell column="status" let-row let-value="value" let-col="column" let-i="index">
  <span [class]="'status status--' + value">{{ value }}</span>
</ng-template>
```

Context `VirtualCellContext<T>`:

| Field | Type | Description |
|---|---|---|
| `$implicit` / `row` | `T` | Row data. |
| `value` | `unknown` | `column.valueAccessor(row)` or `row[column.key]`. |
| `column` | `ColumnView<T>` | Column with its live width. |
| `index` | `number` | Row index in the displayed list. |

### `gnxVirtualHeader` — `VirtualHeaderDef`

```html
<ng-template gnxVirtualHeader column="status" let-col>
  <strong>{{ col.header }}</strong>
</ng-template>
```

Context `VirtualHeaderContext<T>`: `$implicit` / `column` — the `ColumnView<T>`. Sort and resize controls are still added by the table.

### `gnxVirtualCheckboxHeader` / `gnxVirtualCheckboxCell` — custom checkboxes

Replace the native checkboxes in the checkbox column (shown when `selection` is set and `checkboxSelection` is `true`). This works like ngx-datatable's `headerCheckboxable` / `checkboxable` templates with `selectFn` and `onCheckboxChangeFn`. Each template is optional; without one, the native checkbox is used.

```html
<gnx-desktop-virtual-table [dataSource]="source" [columns]="columns" [selection]="selection">
  <ng-template
    gnxVirtualCheckboxHeader
    let-allRowsSelected="allRowsSelected"
    let-indeterminate="indeterminate"
    let-selectFn="selectFn"
  >
    <mat-checkbox
      [checked]="allRowsSelected"
      [indeterminate]="indeterminate"
      (change)="selectFn(!allRowsSelected)"
    />
  </ng-template>

  <ng-template
    gnxVirtualCheckboxCell
    let-isSelected="isSelected"
    let-onCheckboxChangeFn="onCheckboxChangeFn"
  >
    <input type="checkbox" class="my-check" [checked]="isSelected" (click)="onCheckboxChangeFn($event)" />
  </ng-template>
</gnx-desktop-virtual-table>
```

Header context `VirtualCheckboxHeaderContext`:

| Field | Type | Description |
|---|---|---|
| `$implicit` / `allRowsSelected` | `boolean` | Every loaded row is selected. |
| `indeterminate` | `boolean` | Some, but not all, rows are selected. |
| `state` | `'none' \| 'some' \| 'all'` | Combined select-all state. |
| `selectedCount` | `number` | Number of selected rows. |
| `selectFn` | `(checked?: boolean) => void` | `true` selects all loaded rows, `false` clears, no argument toggles. |

Row context `VirtualCheckboxCellContext<T>`:

| Field | Type | Description |
|---|---|---|
| `$implicit` / `row` | `T` | Row data. |
| `index` | `number` | Row index in the displayed list. |
| `isSelected` | `boolean` | Whether the row is selected. |
| `onCheckboxChangeFn` | `(event?: Event) => void` | Toggles the row (or selects it, in `single` mode). |

- Clicks inside the row template don't trigger row-click selection, so your control must call `onCheckboxChangeFn`. Clicking the empty part of the cell still toggles the row.
- Pass the **click** event to `onCheckboxChangeFn` to keep Shift+click range selection. A `change` event works too, but it doesn't carry modifier keys.
- The header template is only rendered in `multi` mode, same as the native select-all.

### `gnxVirtualItem` — `VirtualItemDef`

```html
<ng-template gnxVirtualItem let-patient let-i="index">
  <article class="card">#{{ i + 1 }} {{ patient.name }}</article>
</ng-template>
```

Context `VirtualItemContext<T>`: `$implicit` / `item` (`T`), `index` (`number`).

Without a cell template, a cell shows `valueAccessor(row)` or `row[key]` as text (dates use `toLocaleDateString()`).

## Columns

`ColumnDef<T>`:

| Field | Type | Default | Description |
|---|---|---|---|
| `key` | `string` | **required** | Property name and template key. |
| `header` | `string` | **required** | Header label. |
| `width` | `number` | **required** | Preferred width in px. |
| `minWidth` | `number` | `min(width, 64)` | Lower bound for resize and fit. |
| `maxWidth` | `number` | `1000` | Upper bound for resize. |
| `frozen` | `'left' \| 'right'` | — | Pin the column to a frozen pane. |
| `resizable` | `boolean` | `true` | Show the resize handle. |
| `sortable` | `boolean` | `false` | Show the sort icon. |
| `flex` | `number` | `frozen ? 0 : 1` | Share of leftover width in `flex` / `force` modes. |
| `valueAccessor` | `(row: T) => unknown` | — | Value for default text, sorting and `let-value`. |
| `cellClass` | `string` | — | Only `'td--actions'` on right-frozen columns is currently applied. |

`ColumnMode` (ngx-datatable compatible):

| Mode | Behaviour |
|---|---|
| `standard` | Declared / resized widths only; horizontal scroll when wider than the container. |
| `flex` | Leftover space is shared by `flex` weights. |
| `force` | Fill the container when possible; overflow keeps standard widths. |

Drag-resize works in every mode. `ColumnView<T>` (passed to templates) adds the live `width`, `stickyOffset`, `isFreezeEdge` and `zIndex`.

## Sorting

Both components share the same sorting model.

| `externalSorting` | Who sorts | What to do |
|---|---|---|
| `true` (default) | Your API or the data source | Handle `(sort)` and call `dataSource.applySorts(event.sorts)`. Static sources sort locally; remote sources reload with `PageRequest.sort`. |
| `false` | The component, over loaded rows | Nothing required; `(sort)` still fires. |

- **Desktop:** sort icons in column headers. `sortType="multi"` stacks sorts; headers show a priority number when two or more columns are sorted. Changing `sortType` clears internal sorts.
- **Mobile:** cards have no headers, so pass `sortColumns` to get a "Sort by" bar (single column), or call `sortBy()` from your own controls.

```html
<gnx-mobile-virtual-list
  [dataSource]="source"
  [sortColumns]="columns"
  [externalSorting]="false"
  (sort)="onSort($event)"
>
  <ng-template gnxVirtualItem let-patient>…</ng-template>
</gnx-mobile-virtual-list>
```

Internal sorting reorders only the rows loaded so far, so with an infinite feed new pages are merged into the sorted order as they arrive. With the `offset` strategy, use external sorting: unloaded rows sort last, so the visible range no longer matches server offsets.

`SortEvent<T>`: `{ column, prevValue, newValue, sorts }`, where `sorts` is the full `SortPropDir[]` (`{ prop, dir: 'asc' | 'desc' }`) list to apply.

## Selection

```ts
readonly selection = new SelectionModel<Patient>((p) => p.id);
```

```html
<gnx-desktop-virtual-table
  [dataSource]="source"
  [columns]="columns"
  [selection]="selection"
  selectionType="multi"
  [checkboxSelection]="true"
/>
```

| Interaction | `multi` | `single` |
|---|---|---|
| Click | Select only this row (toggle when the checkbox column is shown) | Select; click again to clear |
| Ctrl/Cmd + click | Toggle row | — |
| Shift + click | Select range from the anchor row | — |
| Header checkbox | Select all / clear (indeterminate when partial) | Hidden |
| Ctrl/Cmd + A, Escape | Select all, clear | Escape clears |

`SelectionModel<T>`:

- Signals: `ids` (`Signal<Set<RowId>>`), `count`, `isEmpty`, `anchorId`.
- Queries: `isSelected(item)`, `isSelectedId(id)`, `getSelectAllState(items)` → `'none' | 'some' | 'all'`.
- Commands: `select`, `deselect`, `toggle`, `selectOnly`, `selectMany`, `selectAll(items)`, `toggleSelectAll(items)`, `selectRangeTo(item, items, index)`, `clear`.
- Pointer helpers used by the table: `handleClick`, `handleCheckboxClick`, `handleSingleClick`.

Selection is id-based, so it survives scrolling, sorting and page reloads.

To restyle the checkboxes, see [custom checkboxes](#gnxvirtualcheckboxheader--gnxvirtualcheckboxcell--custom-checkboxes).

## Per-row heights

`rowHeight` (desktop) and `itemSize` (mobile) accept a fixed height or a function `(row: T | null, index: number) => number`. Heights are in px; for the mobile list they include the gap below each card.

```ts
readonly expanded = signal(new Set<number>());

readonly rowHeight = (row: Patient | null): number => {
  if (!row) return 44; // still loading
  const base = row.notes ? 68 : 44;
  return this.expanded().has(row.id) ? base + 48 : base;
};

readonly cardHeight = (patient: Patient | null): number =>
  patient?.notes ? 196 : 156;
```

```html
<gnx-desktop-virtual-table [dataSource]="source" [columns]="columns" [rowHeight]="rowHeight" />

<gnx-mobile-virtual-list [dataSource]="source" [itemSize]="cardHeight">
  <ng-template gnxVirtualItem let-patient>…</ng-template>
</gnx-mobile-virtual-list>
```

- `row` is `null` for rows that are still loading (offset strategy), so return an estimate for placeholders.
- Signals read inside the function are tracked — e.g. read an `expanded` signal to grow a row on click.
- Works with every data strategy, including infinite feeds: heights are computed for rows as they load.
- Frozen-column panes share the same heights, so pinned and scrolling cells stay aligned.
- When rows above the viewport change height, scroll position is corrected so visible rows don't jump.
- Your template must fit inside the height you return; content is not measured.
- `scrollToIndex(index, behavior?)` scrolls a row to the top of the list or table.

## Custom viewports

For your own `cdk-virtual-scroll-viewport`, add the `gnxItemSizes` directive (`VariableSizeVirtualScroll`) instead of `itemSize`:

```ts
readonly sizes = computed(() => resolveItemSizes(this.source.items(), this.cardHeight));
```

```html
<cdk-virtual-scroll-viewport [gnxItemSizes]="sizes()" [gnxMinBufferPx]="400" [gnxMaxBufferPx]="800">
  <div *cdkVirtualFor="let item of source.items(); let i = index" [style.height.px]="sizes()[i]">…</div>
</cdk-virtual-scroll-viewport>
```

| Input | Type | Default | Description |
|---|---|---|---|
| `gnxItemSizes` | `ArrayLike<number>` | **required** | Height of each item by index. |
| `gnxMinBufferPx` | `number` | `200` | Render more rows when less than this many px are buffered beyond the viewport. |
| `gnxMaxBufferPx` | `number` | `400` | Buffer size to render up to. |

The directive provides a `VariableSizeVirtualScrollStrategy` per viewport (`setItemSizes`, `setBuffer`, `offsetOf`, `totalSize`, `scrollToIndex`), so several viewports on one page are independent.

## Utilities

| Function | Description |
|---|---|
| `resolveItemSizes(items, size)` | `Float64Array` of heights from a number or `VirtualItemSizeFn`. |
| `totalItemSize(sizes)` | Sum of heights (total content height). |
| `resolveColumnMeta(col)` | Column with resolved `minWidth`, `maxWidth`, `flex`, `resizable`. |
| `fitColumnsToContainer(metas, width, baseWidths, mode)` | Widths after applying a `ColumnMode`. |
| `buildColumnViews(columns)` / `buildColumnViewsFromWidths(columns, widths)` | `ColumnView`s with frozen offsets. |
| `totalColumnsWidth(columns)` / `frozenWidth(columns, side)` | Width sums. |
| `nextSorts(current, prop, sortType)` | Next sort list after a header click. |
| `sortItemsInternal(items, sorts, columns)` | Stable client-side sort; `null` (loading) rows go last. |
| `normalizeSorts(input)` / `normalizeSortDir(dir)` | Normalise sort inputs. |
| `sortValue(row, key, columns)` | Comparable value for a column. |
| `nextSortState(current, key)` | *Legacy* single-sort cycle. |

`VirtualCacheManager<T>` is the LRU page cache used by the data source (`get`, `set`, `has`, `patchItem`, `clear`, `stats`).

## Types

Enums: `ColumnMode`, `SelectionType`, `SortDirection`, `SortType`.

Types: `CacheStats`, `ColumnDef`, `ColumnView`, `InnerSortEvent`, `PageRequest`, `PageResult`, `PaginationStrategy`, `ResolvedColumnWidth`, `RowId`, `SortEvent`, `SortPropDir`, `SortState`, `VirtualCellContext`, `VirtualDataSourceConfig`, `VirtualFetchFn`, `VirtualFilterFn`, `VirtualHeaderContext`, `VirtualItemContext`, `VirtualItemSizeFn`.

## Styling

### Row striping and debug line

```html
<gnx-desktop-virtual-table [dataSource]="source" [columns]="columns" [showDebugInfo]="false" [striped]="true" />
```

- Every row gets `table-row--even` or `table-row--odd` from its 0-based data index, consistent across frozen and scrolling panes.
- `striped` applies a default background to odd rows. Override it with the `--gnx-row-stripe` CSS variable.

### CSS hooks (desktop)

| Selector | Applied to |
|---|---|
| `.table-row--even` / `.table-row--odd` | Rows by index. |
| `.table-row--selected` | Selected rows. |
| `.table-row--hover` | Hovered row (all three panes together). |
| `.td--skeleton` | Cells of rows that are still loading. |
| `.th--sorted` / `.th--resizing` | Sorted / resizing headers. |
| `.desktop-shell--striped` / `.desktop-shell--resizing` | Table root while striped / resizing. |
| `body.gnx-col-resizing` | Document body during a column drag. |

| CSS variable | Description |
|---|---|
| `--gnx-row-bg` | Row background. |
| `--gnx-row-stripe` | Odd-row background when `striped` is on (default `#f6f8fa`). |

The mobile list renders loading rows with `.item-skeleton`.

## Build this package (from monorepo root)

```bash
npm run build:lib
```

Output: `dist/gnx-virtual-scroll`

## Publish

```bash
npm run build:lib
cd dist/gnx-virtual-scroll
npm publish
```
