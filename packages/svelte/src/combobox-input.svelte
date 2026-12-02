<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // The text field: typing filters the rows and opens the panel.
  import type { HTMLInputAttributes } from "svelte/elements";
  import { chain, getComboboxScope } from "./combobox-compound.svelte.js";

  let { ...rest }: HTMLInputAttributes = $props();
  const scope = getComboboxScope();
  const view = $derived.by(() => {
    scope?.track();
    const compound = scope?.compound;
    return {
      open: compound?.isOpen() ?? false,
      active: compound?.activeId(),
      disabled: compound?.disabled() ?? false,
      readOnly: compound?.readOnly() ?? false,
      query: compound?.query() ?? "",
    };
  });
</script>

<input
  type="text"
  role="combobox"
  data-part="input"
  id={scope?.compound.inputId}
  aria-controls={scope?.compound.listId}
  aria-autocomplete="list"
  aria-expanded={view.open ? "true" : "false"}
  aria-activedescendant={view.active}
  disabled={view.disabled}
  readonly={view.readOnly}
  value={view.query}
  {...rest}
  oninput={(event) => {
    const input = event.currentTarget;
    scope?.compound.dispatch({ type: "type", text: input.value });
    if (scope !== undefined && input.value !== scope.compound.query()) input.value = scope.compound.query();
    chain(rest.oninput, event);
  }}
/>
