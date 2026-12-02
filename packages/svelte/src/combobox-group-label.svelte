<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // The heading of the surrounding group.
  import type { HTMLAttributes } from "svelte/elements";
  import { getGroupLabelId } from "./combobox-compound.svelte.js";

  let { children, ...rest }: HTMLAttributes<HTMLDivElement> = $props();
  const id = getGroupLabelId();
</script>

<div {id} data-part="label" data-scope="group" {...rest}>{@render children?.()}</div>
