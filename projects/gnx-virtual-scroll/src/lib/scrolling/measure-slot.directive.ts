import { DestroyRef, Directive, ElementRef, effect, inject, input } from '@angular/core';
import { RowId } from '../models/virtual-scroll.models';
import { AutoSizeMeasurer } from './auto-size-measurer';

/**
 * Reports this element's height to an {@link AutoSizeMeasurer} as row `key`.
 *
 * Virtual scroll recycles views, so the same element can show another row;
 * the binding follows `gnxMeasureKey`. A null measurer or key stops measuring
 * (e.g. auto size off, or a loading placeholder row).
 *
 * ```html
 * <div [gnxMeasureSlot]="measurer" [gnxMeasureKey]="row ? row.id : null">
 * ```
 */
@Directive({ selector: '[gnxMeasureSlot]' })
export class MeasureSlot {
  readonly measurer = input<AutoSizeMeasurer | null>(null, { alias: 'gnxMeasureSlot' });
  readonly key = input<RowId | null>(null, { alias: 'gnxMeasureKey' });
  /** Distinguishes several measured elements of one row (e.g. table cells). */
  readonly part = input('', { alias: 'gnxMeasurePart' });

  constructor() {
    const element: Element = inject(ElementRef).nativeElement;
    let bound: AutoSizeMeasurer | null = null;

    effect(() => {
      const measurer = this.measurer();
      const key = this.key();
      const part = this.part();
      if (bound && bound !== measurer) {
        bound.unobserve(element);
      }
      bound = measurer;
      if (!measurer) {
        return;
      }
      if (key == null) {
        measurer.unobserve(element);
      } else {
        measurer.observe(element, key, part);
      }
    });

    inject(DestroyRef).onDestroy(() => bound?.unobserve(element));
  }
}
