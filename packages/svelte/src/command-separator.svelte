<script module lang="ts">
  // @stable — follows semver.
  import type { HTMLAttributes } from "svelte/elements";

  /** Props for `CommandSeparator`: a divider between rows or groups. */
  export type CommandSeparatorProps = HTMLAttributes<HTMLDivElement>;
</script>

<script lang="ts">
  let { ...rest }: CommandSeparatorProps = $props();
</script>

<div role="separator" data-slot="command-separator" {...rest}></div>
