<script module lang="ts">
  // @stable — follows semver.
  import type { HTMLAttributes } from "svelte/elements";

  /** Props for `WaterfallRowHeader`: a row's header cell, with the span's label and its indicator. */
  export interface WaterfallRowHeaderProps extends HTMLAttributes<HTMLDivElement> {}
</script>

<script lang="ts">
  let { children, ...rest }: WaterfallRowHeaderProps = $props();
</script>

<div role="rowheader" data-slot="waterfall-row-header" {...rest}>{@render children?.()}</div>
