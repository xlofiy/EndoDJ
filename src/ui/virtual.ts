/** Virtual scrolling (pure): which rows of a fixed-height list are in or near the viewport. */
export function visibleRange(scrollTop: number, viewH: number, n: number, rowH: number, overscan: number): [first: number, last: number] {
  const first = Math.min(n, Math.max(0, Math.floor(scrollTop / rowH) - overscan));
  const last = Math.min(n, Math.max(first, Math.ceil((scrollTop + viewH) / rowH) + overscan));
  return [first, last];
}
