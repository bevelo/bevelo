<script module lang="ts">
  // @stable — follows semver.
  import type { HTMLAttributes } from "svelte/elements";

  /** Props for `WaterfallColumnHeader`: a column header in a trace's header row. */
  export interface WaterfallColumnHeaderProps extends HTMLAttributes<HTMLDivElement> {}
</script>

<script lang="ts">
  let { children, ...rest }: WaterfallColumnHeaderProps = $props();
</script>

<div role="columnheader" data-slot="waterfall-column-header" {...rest}>{@render children?.()}</div>
