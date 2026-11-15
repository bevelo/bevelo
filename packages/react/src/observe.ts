// Fresh element rects on resize or scroll: @ui-kit/dnd's observer, which reads
// ResizeObserver at call time and skips it where it is absent (jsdom, SSR).
export { measureRects, observeRects } from "@ui-kit/dnd";
export type { MeasuredSource } from "@ui-kit/dnd";
