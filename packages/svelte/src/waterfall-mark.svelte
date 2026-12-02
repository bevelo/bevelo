<script module lang="ts">
  // @stable — follows semver.
  import type { HTMLAttributes } from "svelte/elements";

  /** Props for `WaterfallMark`: a marker at a moment on the axis, such as a page event. */
  export interface WaterfallMarkProps extends HTMLAttributes<HTMLDivElement> {
    /** The moment it marks, on the trace's clock. */
    time?: number | undefined;
  }
</script>

<script lang="ts">
  import { waterfallTraceOffset } from "@bevelo/core";
  import { FALLBACK_RANGE, waterfallTrace } from "./waterfall-trace.js";

  let { time, style, children, ...rest }: WaterfallMarkProps = $props();

  const trace = waterfallTrace();
  const placed = $derived.by(() => {
    if (time === undefined) return style;
    const offset = `${waterfallTraceOffset(time, trace?.range ?? FALLBACK_RANGE)}%`;
    return `--waterfall-mark: ${offset}; left: ${offset};${style ? ` ${style}` : ""}`;
  });
</script>

<div data-slot="waterfall-mark" style={placed} {...rest}>{@render children?.()}</div>
