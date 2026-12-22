import { Signal, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { map } from 'rxjs';

export type ViewportMode = 'desktop' | 'tablet' | 'mobile';

const DESKTOP = '(min-width: 1024px)';
const TABLET = '(min-width: 768px) and (max-width: 1023.98px)';

function toMode(matches: (query: string) => boolean): ViewportMode {
  if (matches(DESKTOP)) {
    return 'desktop';
  }
  return matches(TABLET) ? 'tablet' : 'mobile';
}

/**
 * Current viewport mode: desktop ≥1024px, tablet 768–1023px, mobile <768px.
 * Must be called in an injection context.
 */
export function injectViewportMode(): Signal<ViewportMode> {
  const breakpoints = inject(BreakpointObserver);
  return toSignal(
    breakpoints
      .observe([DESKTOP, TABLET])
      .pipe(map((state: BreakpointState) => toMode((q) => state.breakpoints[q]))),
    { initialValue: toMode((q) => breakpoints.isMatched(q)) },
  );
}
