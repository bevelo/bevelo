<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // A button that opens and closes the panel; the snippet receives `{ open, disabled }`.
  import type { Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";
  import { chain, getComboboxScope } from "./combobox-compound.svelte.js";

  let {
    children,
    ...rest
  }: Omit<HTMLButtonAttributes, "children"> & {
    children?: Snippet<[{ readonly open: boolean; readonly disabled: boolean }]> | undefined;
  } = $props();
  const scope = getComboboxScope();
  const view = $derived.by(() => {
    scope?.track();
    return { open: scope?.compound.isOpen() ?? false, disabled: scope?.compound.disabled() ?? false };
  });
</script>

<button
  type="button"
  tabindex={-1}
  data-part="trigger"
  aria-controls={scope?.compound.listId}
  aria-expanded={view.open ? "true" : "false"}
  disabled={view.disabled}
  {...rest}
  onclick={(event) => {
    scope?.compound.dispatch({ type: "open", open: !view.open, reason: "imperative" });
    chain(rest.onclick, event);
  }}
>{@render children?.(view)}</button>
