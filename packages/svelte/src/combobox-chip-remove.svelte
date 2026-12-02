<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // Removes the surrounding chip's value.
  import type { HTMLButtonAttributes } from "svelte/elements";
  import { chain, getChipValue, getComboboxScope } from "./combobox-compound.svelte.js";

  let { children, ...rest }: HTMLButtonAttributes = $props();
  const scope = getComboboxScope();
  const chip = getChipValue();
</script>

<button
  type="button"
  tabindex={-1}
  data-part="chip-remove"
  {...rest}
  onclick={(event) => {
    const value = chip?.();
    if (value !== undefined) scope?.compound.dispatch({ type: "remove", value });
    chain(rest.onclick, event);
  }}
>{#if children}{@render children()}{:else}×{/if}</button>
