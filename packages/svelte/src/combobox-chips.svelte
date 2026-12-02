<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // The chips' container.
  import type { HTMLAttributes } from "svelte/elements";

  let { children, ...rest }: HTMLAttributes<HTMLDivElement> = $props();
</script>

<div data-part="chips" {...rest}>{@render children?.()}</div>
