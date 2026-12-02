<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // A rule between groups.
  import type { HTMLAttributes } from "svelte/elements";

  let { ...rest }: HTMLAttributes<HTMLDivElement> = $props();
</script>

<div role="separator" data-part="separator" {...rest}></div>
