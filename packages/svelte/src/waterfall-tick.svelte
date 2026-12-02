<script module lang="ts">
  // @stable — follows semver.
  import type { HTMLAttributes } from "svelte/elements";

  /** Props for `WaterfallTick`: one tick, placed at its time on the axis. */
  export interface WaterfallTickProps extends HTMLAttributes<HTMLSpanElement> {
    /** The tick's time, on the trace's clock. */
    time: number;
  }
</script>

<script lang="ts">
  import { waterfallTraceOffset } from "@bevelo/core";
  import { FALLBACK_RANGE, waterfallTrace } from "./waterfall-trace.js";

  let { time, style, children, ...rest }: WaterfallTickProps = $props();

  const trace = waterfallTrace();
  const placed = $derived.by(() => {
    const offset = `${waterfallTraceOffset(time, trace?.range ?? FALLBACK_RANGE)}%`;
    return `--waterfall-tick: ${offset}; left: ${offset};${style ? ` ${style}` : ""}`;
  });
</script>

<span data-slot="waterfall-tick" style={placed} {...rest}>{@render children?.()}</span>
