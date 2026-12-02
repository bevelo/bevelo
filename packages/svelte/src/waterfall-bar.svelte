<script module lang="ts">
  // @stable — follows semver.
  import type { HTMLAttributes } from "svelte/elements";

  /** Props for `WaterfallBar`: the row's span as a bar, placed by `--waterfall-start` and `--waterfall-size`. */
  export interface WaterfallBarProps extends HTMLAttributes<HTMLDivElement> {}
</script>

<script lang="ts">
  import { waterfallTraceBarStyle } from "@bevelo/core";
  import { FALLBACK_RANGE, waterfallRow, waterfallTrace } from "./waterfall-trace.js";

  let { style, ...rest }: WaterfallBarProps = $props();

  const trace = waterfallTrace();
  const row = waterfallRow();
  const placed = $derived.by(() => {
    const bar = waterfallTraceBarStyle(row ? trace?.spans.get(row.value) : undefined, trace?.range ?? FALLBACK_RANGE);
    return `--waterfall-start: ${bar["--waterfall-start"]}; --waterfall-size: ${bar["--waterfall-size"]};${style ? ` ${style}` : ""}`;
  });
</script>

<div data-slot="waterfall-bar" style={placed} {...rest}></div>
