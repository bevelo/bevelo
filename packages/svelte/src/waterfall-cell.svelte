<script module lang="ts">
  // @stable — follows semver.
  import type { HTMLAttributes } from "svelte/elements";

  /** Props for `WaterfallCell`: a plain cell in a trace row. */
  export interface WaterfallCellProps extends HTMLAttributes<HTMLDivElement> {}
</script>

<script lang="ts">
  let { children, ...rest }: WaterfallCellProps = $props();
</script>

<div role="cell" data-slot="waterfall-cell" {...rest}>{@render children?.()}</div>
