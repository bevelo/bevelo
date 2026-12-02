<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // One selected value as a chip; a `ComboboxChipRemove` inside removes it.
  import type { HTMLAttributes } from "svelte/elements";
  import { setChipValue } from "./combobox-compound.svelte.js";

  let { value, children, ...rest }: HTMLAttributes<HTMLSpanElement> & { value?: string | undefined } = $props();
  setChipValue(() => value);
</script>

<span data-part="chip" {...rest}>{@render children?.()}</span>
