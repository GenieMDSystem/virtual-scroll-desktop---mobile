import { Injectable, computed, inject, signal } from '@angular/core';
import { PatientVirtualDataSource } from '../../demo/patient/patient.data-source';
import { injectViewportMode } from '../viewport/viewport-mode';

export type ViewChoice = 'auto' | 'desktop' | 'mobile';
export type DataChoice = 'infinite' | 'memory';

/**
 * View (desktop table / mobile cards) and data (infinite feed / in-memory)
 * choices shared by every demo page, so they carry across navigation.
 */
@Injectable({ providedIn: 'root' })
export class DemoSettings {
  private readonly patients = inject(PatientVirtualDataSource);
  private readonly viewport = injectViewportMode();

  readonly viewChoice = signal<ViewChoice>('auto');

  /** Breakpoint result used when the view choice is `auto`. */
  readonly autoView = computed(() =>
    this.viewport() === 'mobile' ? 'mobile' : 'desktop',
  );

  readonly view = computed(() => {
    const choice = this.viewChoice();
    return choice === 'auto' ? this.autoView() : choice;
  });

  readonly isMobile = computed(() => this.view() === 'mobile');

  /** null while another strategy (offset / cursor) is picked on Data loading. */
  readonly data = computed((): DataChoice | null => {
    switch (this.patients.strategy()) {
      case 'infinite':
        return 'infinite';
      case 'static':
        return 'memory';
      default:
        return null;
    }
  });

  setView(choice: ViewChoice): void {
    this.viewChoice.set(choice);
  }

  setData(choice: DataChoice): void {
    if (this.data() !== choice) {
      this.patients.setStrategy(choice === 'memory' ? 'static' : 'infinite');
    }
  }
}
