<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // Selects every enabled row, or clears them once all are chosen; the snippet
  // receives `{ checked, indeterminate }`.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { chain, getComboboxScope } from "./combobox-compound.svelte.js";

  let {
    children,
    ...rest
  }: Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
    children?: Snippet<[{ readonly checked: boolean; readonly indeterminate: boolean }]> | undefined;
  } = $props();
  const scope = getComboboxScope();
  const view = $derived.by(() => {
    scope?.track();
    return scope?.compound.selectAllState() ?? { checked: false, indeterminate: false };
  });
</script>

<div
  role="option"
  data-part="select-all"
  aria-selected={view.checked ? "true" : "false"}
  data-indeterminate={view.indeterminate ? "" : undefined}
  {...rest}
  onmousedown={(event) => event.preventDefault()}
  onclick={(event) => {
    scope?.compound.selectAll();
    chain(rest.onclick, event);
  }}
>{#if children}{@render children(view)}{:else}Select all{/if}</div>
