<script module lang="ts">
  // @stable — follows semver.
  import type { HTMLAttributes } from "svelte/elements";

  /** Props for `TriggerMenuSeparator`: a divider between items or groups. */
  export type TriggerMenuSeparatorProps = HTMLAttributes<HTMLDivElement>;
</script>

<script lang="ts">
  let { ...rest }: TriggerMenuSeparatorProps = $props();
</script>

<div role="separator" data-part="separator" {...rest}></div>
