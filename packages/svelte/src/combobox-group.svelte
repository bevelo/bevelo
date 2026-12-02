<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // A labelled run of rows; a `ComboboxGroupLabel` inside names it.
  import type { HTMLAttributes } from "svelte/elements";
  import { setGroupLabelId } from "./combobox-compound.svelte.js";

  let { children, ...rest }: HTMLAttributes<HTMLDivElement> = $props();
  const uid = $props.id();
  const id = `bevelo-combobox-group-${uid}`;
  setGroupLabelId(id);
</script>

<div role="group" data-part="group" aria-labelledby={id} {...rest}>{@render children?.()}</div>
