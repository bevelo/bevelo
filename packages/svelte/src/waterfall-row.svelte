<script module lang="ts">
  // @stable — follows semver.
  import type { HTMLAttributes } from "svelte/elements";

  /** Props for `WaterfallRow`: one span's row. A press selects it. */
  export interface WaterfallRowProps extends HTMLAttributes<HTMLDivElement> {
    /** The span's value, as in the waterfall's `items`. */
    value?: string | undefined;
  }
</script>

<script lang="ts">
  import { setWaterfallRow, waterfallTrace } from "./waterfall-trace.js";

  let { value = "", children, onclick, ...rest }: WaterfallRowProps = $props();

  const trace = waterfallTrace();
  setWaterfallRow({
    get value() {
      return value;
    },
  });
  const selected = $derived(Boolean(value && trace?.value === value));
</script>

<div
  role="row"
  data-slot="waterfall-row"
  data-value={value}
  aria-selected={selected ? "true" : undefined}
  data-selected={selected ? "" : undefined}
  onclick={(event) => {
    if (value) trace?.select(value);
    onclick?.(event);
  }}
  {...rest}
>
  {@render children?.()}
</div>
