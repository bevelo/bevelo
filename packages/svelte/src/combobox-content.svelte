<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // The panel: rendered while the combobox is open, or always with `keepMounted`.
  import type { HTMLAttributes } from "svelte/elements";
  import { getComboboxScope } from "./combobox-compound.svelte.js";

  let { keepMounted = false, children, ...rest }: HTMLAttributes<HTMLDivElement> & { keepMounted?: boolean | undefined } =
    $props();
  const scope = getComboboxScope();
  const open = $derived.by(() => {
    scope?.track();
    return scope?.compound.isOpen() ?? true;
  });
</script>

{#if open || keepMounted}
  <div data-part="content" data-open={open ? "" : undefined} hidden={!open} {...rest}>{@render children?.()}</div>
{/if}
