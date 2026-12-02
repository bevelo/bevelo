<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // A decorative icon for the selected value beside the field.
  import type { HTMLAttributes } from "svelte/elements";

  let { children, ...rest }: HTMLAttributes<HTMLSpanElement> = $props();
</script>

<span data-part="value-icon" aria-hidden="true" {...rest}>{@render children?.()}</span>
