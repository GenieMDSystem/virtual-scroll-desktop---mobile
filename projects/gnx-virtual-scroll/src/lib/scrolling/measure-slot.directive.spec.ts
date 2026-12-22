import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RowId } from '../models/virtual-scroll.models';
import { AutoSizeMeasurer } from './auto-size-measurer';
import { MeasureSlot } from './measure-slot.directive';

@Component({
  imports: [MeasureSlot],
  template: `
    @if (shown()) {
      <div class="slot" [gnxMeasureSlot]="measurer()" [gnxMeasureKey]="key()"></div>
    }
  `,
})
class Host {
  readonly measurer = signal<AutoSizeMeasurer | null>(null);
  readonly key = signal<RowId | null>('a');
  readonly shown = signal(true);
}

function fakeMeasurer() {
  const measurer = new AutoSizeMeasurer({ createObserver: () => null as unknown as ResizeObserver });
  return {
    measurer,
    observe: vi.spyOn(measurer, 'observe'),
    unobserve: vi.spyOn(measurer, 'unobserve'),
  };
}

describe('MeasureSlot', () => {
  function render() {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const slot = () => fixture.nativeElement.querySelector('.slot') as HTMLElement;
    return { fixture, host: fixture.componentInstance, slot };
  }

  it('observes the element under its row key', () => {
    const { fixture, host, slot } = render();
    const { measurer, observe } = fakeMeasurer();
    host.measurer.set(measurer);
    fixture.detectChanges();
    expect(observe).toHaveBeenCalledWith(slot(), 'a', '');
  });

  it('follows the key when the view is recycled for another row', () => {
    const { fixture, host, slot } = render();
    const { measurer, observe } = fakeMeasurer();
    host.measurer.set(measurer);
    fixture.detectChanges();

    host.key.set('b');
    fixture.detectChanges();
    expect(observe).toHaveBeenLastCalledWith(slot(), 'b', '');
  });

  it('stops measuring for a placeholder (null key)', () => {
    const { fixture, host, slot } = render();
    const { measurer, unobserve } = fakeMeasurer();
    host.measurer.set(measurer);
    fixture.detectChanges();

    host.key.set(null);
    fixture.detectChanges();
    expect(unobserve).toHaveBeenCalledWith(slot());
  });

  it('releases the element when the measurer is removed or the view is destroyed', () => {
    const { fixture, host, slot } = render();
    const first = fakeMeasurer();
    host.measurer.set(first.measurer);
    fixture.detectChanges();
    const el = slot();

    host.measurer.set(null);
    fixture.detectChanges();
    expect(first.unobserve).toHaveBeenCalledWith(el);

    const second = fakeMeasurer();
    host.measurer.set(second.measurer);
    fixture.detectChanges();
    host.shown.set(false);
    fixture.detectChanges();
    expect(second.unobserve).toHaveBeenCalledWith(el);
  });
});
