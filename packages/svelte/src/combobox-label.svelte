<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // The field's visible label, tied to the input.
  import type { HTMLLabelAttributes } from "svelte/elements";
  import { getComboboxScope } from "./combobox-compound.svelte.js";

  let { children, ...rest }: HTMLLabelAttributes = $props();
  const scope = getComboboxScope();
</script>

<label data-part="label" for={scope?.compound.inputId} {...rest}>{@render children?.()}</label>
