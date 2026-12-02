<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // A polite live region; the snippet receives the match count and the loading view.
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

<div role="status" aria-live="polite" data-part="status" {...rest}>{@render children?.(view)}</div>
