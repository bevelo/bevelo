<script module lang="ts">
  // @stable — follows semver.
  import type { HTMLButtonAttributes } from "svelte/elements";

  /** Props for `WaterfallIndicator`: the row's expand toggle. A press toggles the span without selecting the row. */
  export interface WaterfallIndicatorProps extends HTMLButtonAttributes {}
</script>

<script lang="ts">
  import { waterfallRow, waterfallTrace } from "./waterfall-trace.js";

  let { children, onclick, ...rest }: WaterfallIndicatorProps = $props();

  const trace = waterfallTrace();
  const row = waterfallRow();
  const expanded = $derived(Boolean(row?.value && trace?.expanded.has(row.value)));
</script>

<button
  type="button"
  data-slot="waterfall-indicator"
  data-expanded={expanded ? "" : undefined}
  aria-expanded={expanded ? "true" : "false"}
  onclick={(event) => {
    event.stopPropagation();
    if (row?.value) trace?.toggle(row.value);
    onclick?.(event);
  }}
  {...rest}
>
  {@render children?.()}
</button>
