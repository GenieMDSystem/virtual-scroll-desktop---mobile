import { ChangeDetectionStrategy, Component } from '@angular/core';
import { PatientDesktopTableComponent } from '../../demo/patient/patient-desktop-table';
import { PatientMobileListComponent } from '../../demo/patient/patient-mobile-list';
import { injectViewportMode } from './viewport-mode';

export type { ViewportMode } from './viewport-mode';

@Component({
  selector: 'app-viewport-switcher',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PatientDesktopTableComponent, PatientMobileListComponent],
  templateUrl: './viewport-switcher.html',
  styleUrl: './viewport-switcher.scss',
})
export class ViewportSwitcherComponent {
  readonly mode = injectViewportMode();
}
