<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import type { WaterfallTickData } from "@bevelo/core";

  /** Props for `WaterfallAxis`: the time axis. Its children snippet receives `{ ticks }` to render them. */
  export interface WaterfallAxisProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
    /** How many ticks to compute; five when left out. */
    maxTicks?: number | undefined;
    children?: Snippet<[{ readonly ticks: readonly WaterfallTickData[] }]> | undefined;
  }
</script>

<script lang="ts">
  import { waterfallTraceTicks } from "@bevelo/core";
  import { FALLBACK_RANGE, waterfallTrace } from "./waterfall-trace.js";

  let { maxTicks, children, ...rest }: WaterfallAxisProps = $props();

  const trace = waterfallTrace();
  const ticks = $derived(waterfallTraceTicks(trace?.range ?? FALLBACK_RANGE, maxTicks));
</script>

<div data-slot="waterfall-axis" {...rest}>{@render children?.({ ticks })}</div>
