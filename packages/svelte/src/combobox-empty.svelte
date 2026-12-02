<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // Shown while no row matches the query; the snippet receives the status view.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { getComboboxScope, statusState } from "./combobox-compound.svelte.js";
  import type { ComboboxStatusState } from "./combobox-compound.svelte.js";

  let {
    children,
    ...rest
  }: Omit<HTMLAttributes<HTMLDivElement>, "children"> & { children?: Snippet<[ComboboxStatusState]> | undefined } = $props();
  const scope = getComboboxScope();
  const view = $derived(statusState(scope));
</script>

{#if scope === undefined || view.empty}
  <div data-part="empty" {...rest}>{@render children?.(view)}</div>
{/if}
