# gnx-virtual-scroll

Enterprise Angular CDK virtual scroll library — desktop virtualized table, mobile card list, shared data source, cache, frozen columns, resize, selection, internal/external sorting, and per-row heights.

- **`gnx-desktop-virtual-table`** — three-pane table (frozen left | scrolling center | frozen right) with sort, resize, selection and custom cell/header templates.
- **`gnx-mobile-virtual-list`** — virtualized card list with a custom item template and internal/external sorting.
- **`VirtualDataSource`** — one data source for both components: static array, infinite feed, offset pages or cursor pages, with an LRU page cache.
- **Per-row heights** — fixed or per-row height functions on both components, including infinite feeds.
- **Loading and no-data states** — skeleton loading or your own loading / empty / error design on both components; the desktop header stays visible.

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
- [Auto-measured heights](#auto-measured-heights)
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
| `viewState` | `Signal<'loading' \| 'empty' \| 'ready'>` | What the body shows — drives the [loading / no-data templates](#gnxvirtualloading--gnxvirtualnodata--loading-and-no-data-states). |
| `cacheStats` | `Signal<CacheStats>` | `{ pageCount, maxPages, hits, misses }`. |
| `resetCount` | `Signal<number>` | Bumped by `setData`, `reset` and `reload` (not by filter, sort or page loads). [Auto-measured heights](#auto-measured-heights) are cleared when it changes. |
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
| `reload()` | Re-run the current query (same strategy, filter and sorts) — e.g. retry after an error. |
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
| `rowHeight` | `number \| VirtualItemSizeFn<T>` | `44` | Fixed row height in px, or `(row, index) => px` — see [Per-row heights](#per-row-heights). With `autoSize`, the estimate for rows not measured yet. |
| `autoSize` | `boolean` | `false` | Size each row to its tallest cell — see [Auto-measured heights](#auto-measured-heights). |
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
| `loadingMessage` | `string` | `'Loading…'` | Built-in loading text (when no `gnxVirtualLoading` template). |
| `noDataMessage` | `string` | `'No data to display'` | Built-in no-data text (when no `gnxVirtualNoData` template). |
| `skeletonCount` | `number` | `0` | Skeleton rows while loading — see [skeleton loading](#gnxvirtualskeleton--skeleton-loading). `0` = spinner. |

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
| `<ng-template gnxVirtualLoading>` | Custom loading state below the header — see [loading and no-data states](#gnxvirtualloading--gnxvirtualnodata--loading-and-no-data-states). |
| `<ng-template gnxVirtualNoData>` | Custom no-data / no-results / error state below the header. |
| `<ng-template gnxVirtualSkeleton [column]="key">` | Custom skeleton cell for loading rows (one column, or all columns without `column`). |

### Public methods

| Method | Description |
|---|---|
| `scrollToIndex(index, behavior = 'auto')` | Scroll the row at `index` to the top of the table body. |
| `invalidateSizes()` | `autoSize`: forget every measured row height; rendered rows are measured again. |
| `invalidateSize(key: RowId)` | `autoSize`: forget one row's height (its `trackBy` key). |

Use `viewChild(DesktopVirtualTableComponent)` to call them. Read-only signals: `contentHeightPx` (total body height), `measuredCount` (rows measured so far with `autoSize`).

### Behaviour

- Rows without data (`null`, offset strategy) render skeleton cells.
- Frozen panes scroll vertically with the center pane; mouse-wheel over a frozen pane scrolls the table.
- Columns with `resizable !== false` show a drag handle on the header's right edge.
- With `selection`: Ctrl/Cmd+A selects all (multi) and Escape clears, while the table has focus.
- Loading and error pills appear in the header from `dataSource.loading()` / `dataSource.error()`.
- With no rows, a loading or no-data state fills the body while the column header stays visible (and still scrolls sideways).

## Mobile list — `gnx-mobile-virtual-list`

`MobileVirtualListComponent<T>`

### Inputs

| Input | Type | Default | Description |
|---|---|---|---|
| `dataSource` | `VirtualDataSource<T>` | **required** | Items to display. |
| `itemSize` | `number \| VirtualItemSizeFn<T>` | `156` | Item height in px **including the gap below each card**, or `(item, index) => px`. With `autoSize`, the estimate for items not measured yet. |
| `autoSize` | `boolean` | `false` | Size each item to its rendered template — see [Auto-measured heights](#auto-measured-heights). |
| `title` | `string` | `'Mobile Virtual List'` | Heading in the built-in meta header. |
| `ariaLabel` | `string` | `'Virtual list'` | `aria-label` of the list. |
| `fitToContent` | `boolean` | `true` | Shrink the viewport to the content height when the list is shorter than its parent. |
| `showMeta` | `boolean` | `true` | Show the built-in title / counts header. |
| `sortColumns` | `ColumnDef<T>[]` | `[]` | Columns available for sorting — the same array you pass to the desktop table works. `sortable` columns appear in the sort bar; `valueAccessor` is used for internal sorting. |
| `showSortBar` | `boolean` | `true` | Show the built-in "Sort by" bar (select + Asc/Desc button) when `sortColumns` has sortable columns. |
| `externalSorting` | `boolean` | `true` | `true`: host/API sorts via `(sort)`; `false`: the list sorts loaded items itself. |
| `sortChange` | `(event: SortEvent<T>) => void` | no-op | Callback alternative to the `(sort)` output (same payload). |
| `loadingMessage` | `string` | `'Loading…'` | Built-in loading text (when no `gnxVirtualLoading` template). |
| `noDataMessage` | `string` | `'No data to display'` | Built-in no-data text (when no `gnxVirtualNoData` template). |
| `skeletonCount` | `number` | `0` | Skeleton cards while loading — see [skeleton loading](#gnxvirtualskeleton--skeleton-loading). `0` = spinner. |

### Outputs

| Output | Payload | Description |
|---|---|---|
| `sort` | `SortEvent<T>` | Fired on every sort change, in both internal and external mode. |

### Content templates

| Directive | Description |
|---|---|
| `<ng-template gnxVirtualItem let-item let-i="index">` | **Required.** Card template for each loaded item. |
| `<ng-template gnxVirtualLoading>` | Custom loading state below the title / sort bar. |
| `<ng-template gnxVirtualNoData>` | Custom no-data / no-results / error state below the title / sort bar. |
| `<ng-template gnxVirtualSkeleton let-i>` | Custom skeleton card for loading items. |

Rows that are not loaded yet (offset strategy) render a skeleton instead of your template.

### Public methods

| Method | Description |
|---|---|
| `scrollToIndex(index, behavior = 'auto')` | Scroll the item at `index` to the top of the list. |
| `sortBy(prop \| null, dir = 'asc')` | Sort by one column, or clear with `null`. Emits `(sort)`. |
| `toggleSortDirection()` | Flip the current sort between ascending and descending. |
| `invalidateSizes()` | `autoSize`: forget every measured height; rendered items are measured again. |
| `invalidateSize(key: RowId)` | `autoSize`: forget one item's height (its `trackBy` key). |

Read-only signals: `activeSorts`, `primarySort`, `displayItems` (items in display order), `contentHeightPx`, `measuredCount`.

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

### `gnxVirtualLoading` / `gnxVirtualNoData` — loading and no-data states

Project any design for an empty body. Both directives work in the desktop table and the mobile list. Each one is optional; without it, a built-in state is shown (text from `loadingMessage` / `noDataMessage`).

- **Desktop** — the state covers the body only; the column header (all panes, checkbox column, sort / resize) stays visible.
- **Mobile** — the state replaces the cards; the title and sort bar stay visible. Works with `fitToContent`.

Which one is shown comes from `dataSource.viewState()`:

| `viewState` | When |
|---|---|
| `loading` | No rows yet and a request is pending — first page, or a refetch after a filter / sort change. |
| `empty` | Nothing to show — no matches, an empty dataset (including `setData([])`), or a failed load (`error` is set). |
| `ready` | Rows are available; the templates are not rendered. |

```html
<gnx-desktop-virtual-table [dataSource]="source" [columns]="columns">
  <ng-template gnxVirtualLoading>
    <my-skeleton-rows count="8" />
  </ng-template>

  <ng-template
    gnxVirtualNoData
    let-filter="filter"
    let-error="error"
    let-reload="reload"
    let-clearFilter="clearFilter"
  >
    @if (error) {
      <my-empty icon="error" [text]="error"><button (click)="reload()">Try again</button></my-empty>
    } @else if (filter) {
      <my-empty icon="search" text="No results for “{{ filter }}”">
        <button (click)="clearFilter()">Clear filter</button>
      </my-empty>
    } @else {
      <my-empty icon="inbox" text="No records yet" />
    }
  </ng-template>
</gnx-desktop-virtual-table>
```

Context `VirtualStateContext` (same for both templates):

| Field | Type | Description |
|---|---|---|
| `$implicit` / `state` | `'loading' \| 'empty'` | Current state. |
| `filter` | `string` | Active filter (`''` when none). |
| `error` | `string \| null` | Last load error. |
| `reload` | `() => void` | `dataSource.reload()` — re-run the current query. |
| `clearFilter` | `() => void` | `dataSource.setFilter('')`. |

Layout: the template renders inside a flex column that fills the body. Use `margin: auto` to center your content, or let it stretch full width (e.g. skeleton rows). Tall content scrolls inside the body. The body keeps a minimum height of `--gnx-state-min-height` (desktop `240px`, mobile `220px`) so the state is visible even when the host has no fixed height.

With the offset strategy and `estimatedTotal`, rows start as `null` placeholders, so you get skeleton rows instead of the loading state.

### `gnxVirtualSkeleton` — skeleton loading

Set `skeletonCount` to show skeleton rows / cards instead of a spinner. They render through the real layout — on desktop every skeleton cell sits in its column (frozen panes, widths, checkbox column), under the visible header.

Skeletons appear:

- while the first page loads, or a refetch after a filter / sort change (`skeletonCount` rows; a `gnxVirtualLoading` template takes priority here);
- appended after the last row while the next infinite / cursor page loads (`skeletonCount` rows);
- for `null` placeholder rows (offset strategy) — always, even with `skeletonCount` at `0`.

Without a template you get the built-in shimmer bar (desktop) / shimmer card (mobile). Project `gnxVirtualSkeleton` to design your own:

```html
<gnx-desktop-virtual-table [dataSource]="source" [columns]="columns" [skeletonCount]="12">
  <!-- Every column without its own skeleton -->
  <ng-template gnxVirtualSkeleton let-i let-col="column">
    <span class="bar" [style.width.%]="45 + ((i * 7 + col.width) % 40)"></span>
  </ng-template>

  <!-- One column -->
  <ng-template gnxVirtualSkeleton column="status">
    <span class="pill-skeleton"></span>
  </ng-template>
</gnx-desktop-virtual-table>

<gnx-mobile-virtual-list [dataSource]="source" [itemSize]="104" [skeletonCount]="8">
  <ng-template gnxVirtualItem let-item>…</ng-template>
  <ng-template gnxVirtualSkeleton let-i>
    <div class="card card--skeleton">…</div>
  </ng-template>
</gnx-mobile-virtual-list>
```

Context `VirtualSkeletonContext<T>`:

| Field | Type | Description |
|---|---|---|
| `$implicit` / `index` | `number` | Row index of the placeholder. |
| `column` | `ColumnView<T> \| null` | Column being rendered (desktop); `null` in the mobile list. |

Skeleton rows are `null` items, so a `rowHeight` / `itemSize` function gets `null` for them — return your typical row height.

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
- Your template must fit inside the height you return; content is not measured. If heights depend on wrapped text or the screen width, use [auto-measured heights](#auto-measured-heights) instead.
- `scrollToIndex(index, behavior?)` scrolls a row to the top of the list or table.

## Auto-measured heights

With `[autoSize]="true"`, rows take the height of their rendered content and are measured after they render — no height function to keep in sync with your template. `itemSize` / `rowHeight` (a number or a function) becomes the **estimate** used for rows that have not rendered yet.

```html
<gnx-mobile-virtual-list [dataSource]="source" [itemSize]="140" [autoSize]="true">
  <ng-template gnxVirtualItem let-patient>
    <article class="card">…</article>
  </ng-template>
</gnx-mobile-virtual-list>

<gnx-desktop-virtual-table [dataSource]="source" [columns]="columns" [rowHeight]="44" [autoSize]="true" />
```

```scss
// Mobile: the card brings its own gap — the list adds none in auto mode
.card {
  margin-bottom: 8px;
}
```

**When to use it**

| Heights are… | Use |
|---|---|
| All the same | `itemSize` / `rowHeight` as a number |
| Known from the data (e.g. "has notes" → 68px, expanded → +48px) | A [height function](#per-row-heights) — exact from the first render |
| Driven by wrapped text, images with intrinsic size, or the screen width | `autoSize` |

**How it works**

- One shared `ResizeObserver` measures every rendered row; changes within a frame are applied together on the next animation frame. Changes under 1px are ignored.
- Sizes are cached by the data source's `trackBy` key, so they survive scrolling, view recycling, sorting and page loads. Loading placeholders (`null` rows) are never cached and keep the estimate height.
- When rows above the viewport change height, the scroll position is corrected so visible rows don't move. Expanding or collapsing a row pushes the rows below it.
- Cached sizes are cleared when the viewport width changes (mobile) or a column width changes (desktop), and on `setData` / `reset` / `reload` of the data source. Call `invalidateSizes()` or `invalidateSize(key)` for anything else that changes a row's layout without resizing it.
- `scrollToIndex(i)` scrolls to the estimated offset, then re-scrolls once after the rows around `i` are measured. `'smooth'` follows the row's offset while the rows it passes are measured.
- Desktop: every cell is measured and the row takes the tallest one (rounded up to whole pixels), so frozen and scrolling panes stay aligned. Cell text wraps instead of being truncated; set `--gnx-auto-cell-padding-y` (default `0.625rem`) for the vertical cell padding.
- With `autoSize` off nothing is measured and rendering is exactly as with fixed or function heights.

**Caveats**

- The estimate decides the scrollbar size and position until rows are measured. A good average keeps the first scrollbar honest; a poor one makes the thumb drift as you scroll.
- Mobile: the item slot has no gap in auto mode — put the spacing in your template (e.g. `margin-bottom` on the card). Margins stay inside the measured slot.
- Rows that animate their height are measured every frame while they animate.
- Desktop rows keep an explicit height so the panes line up; expanded content is clipped for a frame or two until it is measured.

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
| `gnxAutoSize` | `boolean` | `false` | Items render at their natural height and are measured afterwards (see below). |

The directive provides a `VariableSizeVirtualScrollStrategy` per viewport (`setItemSizes`, `setBuffer`, `offsetOf`, `totalSize`, `scrollToIndex`), so several viewports on one page are independent.

To measure items yourself, pair an `AutoSizeMeasurer` with the `gnxMeasureSlot` directive (`MeasureSlot`) and `resolveMeasuredSizes`:

```ts
readonly measurer = new AutoSizeMeasurer({ zone: inject(NgZone) });
readonly sizes = computed(() => {
  this.measurer.version(); // recompute when measurements land
  return resolveMeasuredSizes(this.source.items(), 140, this.source.trackByIndex, this.measurer);
});
// ngOnDestroy: this.measurer.destroy()
```

```html
<cdk-virtual-scroll-viewport [gnxItemSizes]="sizes()" [gnxAutoSize]="true" style="overflow-anchor: none">
  <div
    *cdkVirtualFor="let item of source.items(); let i = index"
    style="display: flow-root"
    [style.height.px]="item ? null : sizes()[i]"
    [gnxMeasureSlot]="measurer"
    [gnxMeasureKey]="item ? source.trackByIndex(i, item) : null"
  >…</div>
</cdk-virtual-scroll-viewport>
```

`AutoSizeMeasurer`: `observe(element, key, part?)`, `unobserve(element)`, `watchWidth(element)` (clear all sizes when its width changes), `invalidateAll()`, `invalidate(key)`, `get(key)`, `count`, `version` (signal), `destroy()`. Options (`AutoSizeMeasurerOptions`): `zone`, `adjust(element, px)` (e.g. add borders), and `createObserver` / `requestFrame` / `cancelFrame` for tests. Several elements can report one row via `gnxMeasurePart` — the row takes the tallest.

## Utilities

| Function | Description |
|---|---|
| `resolveItemSizes(items, size)` | `Float64Array` of heights from a number or `VirtualItemSizeFn`. |
| `totalItemSize(sizes)` | Sum of heights (total content height). |
| `resolveMeasuredSizes(items, estimate, keyOf, measurer)` | Like `resolveItemSizes`, with measured sizes for rows an `AutoSizeMeasurer` has seen. |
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

Types: `AutoSizeMeasurerOptions`, `CacheStats`, `ColumnDef`, `ColumnView`, `InnerSortEvent`, `PageRequest`, `PageResult`, `PaginationStrategy`, `ResolvedColumnWidth`, `RowId`, `SortEvent`, `SortPropDir`, `SortState`, `VirtualCellContext`, `VirtualDataSourceConfig`, `VirtualFetchFn`, `VirtualFilterFn`, `VirtualHeaderContext`, `VirtualItemContext`, `VirtualItemSizeFn`, `VirtualSkeletonContext`, `VirtualStateContext`, `VirtualViewState`.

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
