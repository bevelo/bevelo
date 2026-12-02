<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // The selected row's mark; renders only while its row is selected unless `keepMounted`.
  import type { HTMLAttributes } from "svelte/elements";
  import { getComboboxScope, getItemScope } from "./combobox-compound.svelte.js";

  let { keepMounted = false, children, ...rest }: HTMLAttributes<HTMLSpanElement> & { keepMounted?: boolean | undefined } =
    $props();
  const scope = getComboboxScope();
  const item = getItemScope();
  const selected = $derived.by(() => {
    scope?.track();
    return item?.selected() ?? false;
  });
</script>

{#if selected || keepMounted}
  <span data-part="indicator" aria-hidden="true" data-selected={selected ? "" : undefined} hidden={!selected} {...rest}
    >{@render children?.()}</span
  >
{/if}
