<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // A button that clears the selection and the typed text.
  import type { HTMLButtonAttributes } from "svelte/elements";
  import { chain, getComboboxScope } from "./combobox-compound.svelte.js";

  let { children, ...rest }: HTMLButtonAttributes = $props();
  const scope = getComboboxScope();
  const locked = $derived.by(() => {
    scope?.track();
    return (scope?.compound.disabled() ?? false) || (scope?.compound.readOnly() ?? false);
  });
</script>

<button
  type="button"
  data-part="clear"
  disabled={locked}
  {...rest}
  onclick={(event) => {
    scope?.compound.dispatch({ type: "clear" });
    chain(rest.onclick, event);
  }}
>{#if children}{@render children()}{:else}×{/if}</button>
