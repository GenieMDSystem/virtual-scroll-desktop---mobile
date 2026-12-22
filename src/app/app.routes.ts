import { Routes } from '@angular/router';
import { DemoShellComponent } from './layout/demo-shell';

export const routes: Routes = [
  {
    path: '',
    component: DemoShellComponent,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'responsive' },
      {
        path: 'responsive',
        loadComponent: () =>
          import('./pages/responsive.page').then((m) => m.ResponsivePage),
      },
      {
        path: 'data-loading',
        loadComponent: () =>
          import('./pages/data-loading.page').then((m) => m.DataLoadingPage),
      },
      {
        path: 'frozen-columns',
        loadComponent: () =>
          import('./pages/frozen-columns.page').then((m) => m.FrozenColumnsPage),
      },
      {
        path: 'column-widths',
        loadComponent: () =>
          import('./pages/column-widths.page').then((m) => m.ColumnWidthsPage),
      },
      {
        path: 'sorting',
        loadComponent: () =>
          import('./pages/sorting.page').then((m) => m.SortingPage),
      },
      {
        path: 'filtering',
        loadComponent: () =>
          import('./pages/filtering.page').then((m) => m.FilteringPage),
      },
      {
        path: 'selection',
        loadComponent: () =>
          import('./pages/selection.page').then((m) => m.SelectionPage),
      },
      {
        path: 'custom-templates',
        loadComponent: () =>
          import('./pages/custom-templates.page').then(
            (m) => m.CustomTemplatesPage,
          ),
      },
      {
        path: 'custom-checkbox',
        loadComponent: () =>
          import('./pages/custom-checkbox.page').then(
            (m) => m.CustomCheckboxPage,
          ),
      },
      {
        path: 'row-heights',
        loadComponent: () =>
          import('./pages/row-heights.page').then((m) => m.RowHeightsPage),
      },
      {
        path: 'auto-size',
        loadComponent: () =>
          import('./pages/auto-size.page').then((m) => m.AutoSizePage),
      },
      {
        path: 'loading-states',
        loadComponent: () =>
          import('./pages/loading-states.page').then((m) => m.LoadingStatesPage),
      },
    ],
  },
  { path: '**', redirectTo: 'responsive' },
];
