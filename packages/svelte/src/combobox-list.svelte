<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // The listbox; the snippet receives `items` (or `emptyItems` while the query is empty).
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { getComboboxScope } from "./combobox-compound.svelte.js";
  import type { ComboboxListData } from "./combobox-compound.svelte.js";

  let {
    children,
    ...rest
  }: Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
    children?: Snippet<[{ readonly items: ComboboxListData; readonly highlightedValue: string | undefined }]> | undefined;
  } = $props();
  const NO_ITEMS: ComboboxListData = [];
  const scope = getComboboxScope();
  const view = $derived.by(() => {
    scope?.track();
    return {
      items: scope?.items() ?? NO_ITEMS,
      highlightedValue: scope?.compound.activeValue(),
      multiple: scope?.compound.multiple() ?? false,
    };
  });
</script>

<div
  role="listbox"
  id={scope?.compound.listId}
  data-part="list"
  aria-multiselectable={view.multiple ? "true" : undefined}
  {...rest}
>{@render children?.(view)}</div>
