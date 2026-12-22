import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { DataChoice, DemoSettings, ViewChoice } from './demo-settings';

/** View + Data toggles shown in every demo page toolbar. */
@Component({
  selector: 'app-demo-controls',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
  template: `
    <span class="page__label">View</span>
    <div class="page__group" role="group" aria-label="View">
      @for (option of views; track option.id) {
        <button
          type="button"
          class="page__btn"
          [class.page__btn--active]="settings.viewChoice() === option.id"
          (click)="settings.setView(option.id)"
        >
          {{ option.label }}
          @if (option.id === 'auto') {
            ({{ settings.autoView() }})
          }
        </button>
      }
    </div>

    @if (showData()) {
      <span class="page__label">Data</span>
      <div class="page__group" role="group" aria-label="Data">
        @for (option of dataOptions; track option.id) {
          <button
            type="button"
            class="page__btn"
            [class.page__btn--active]="settings.data() === option.id"
            (click)="settings.setData(option.id)"
          >
            {{ option.label }}
          </button>
        }
      </div>
    }
  `,
  styleUrl: '../../pages/page-shared.scss',
})
export class DemoControlsComponent {
  readonly settings = inject(DemoSettings);

  /** Hide the Data toggle (e.g. when the page has its own strategy picker). */
  readonly showData = input(true);

  readonly views: { id: ViewChoice; label: string }[] = [
    { id: 'auto', label: 'Auto' },
    { id: 'desktop', label: 'Desktop' },
    { id: 'mobile', label: 'Mobile' },
  ];

  readonly dataOptions: { id: DataChoice; label: string }[] = [
    { id: 'infinite', label: 'Infinite feed' },
    { id: 'memory', label: 'In-memory' },
  ];
}
