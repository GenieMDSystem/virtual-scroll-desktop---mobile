import { ChangeDetectionStrategy, Component } from '@angular/core';
import { DemoControlsComponent } from '../features/demo-settings/demo-controls';
import { ViewportSwitcherComponent } from '../features/viewport/viewport-switcher';

@Component({
  selector: 'app-responsive-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DemoControlsComponent, ViewportSwitcherComponent],
  template: `
    <div class="page">
      <header class="page__header">
        <h2>Responsive</h2>
        <p class="page__lead">
          With View on Auto, desktop/tablet use the virtual table and below 768px the mobile card
          list, where follow-up patients get taller cards (per-row heights). Resize the browser,
          or force Desktop / Mobile to compare both on any screen.
        </p>
      </header>
      <div class="page__toolbar">
        <app-demo-controls />
      </div>
      <div class="page__body">
        <app-viewport-switcher />
      </div>
    </div>
  `,
  styleUrl: './page-shared.scss',
})
export class ResponsivePage {}
