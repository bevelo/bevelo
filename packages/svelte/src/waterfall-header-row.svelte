<script module lang="ts">
  // @stable — follows semver.
  import type { HTMLAttributes } from "svelte/elements";

  /** Props for `WaterfallHeaderRow`: the header row of a trace. */
  export interface WaterfallHeaderRowProps extends HTMLAttributes<HTMLDivElement> {}
</script>

<script lang="ts">
  let { children, ...rest }: WaterfallHeaderRowProps = $props();
</script>

<div role="row" data-slot="waterfall-header-row" {...rest}>{@render children?.()}</div>
