<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // One choosable row. It registers its value and label with the root, hides
  // while the query filters it out, and selects on press. The snippet
  // receives `{ selected, highlighted, disabled, maxReached }`.
  import { onDestroy, onMount } from "svelte";
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import type { ComboboxEntry, ComboboxItemState, ComboboxRowRegistration } from "@bevelo/core";
  import { chain, getComboboxScope, setItemScope } from "./combobox-compound.svelte.js";

  let {
    value,
    label,
    keywords,
    disabled = false,
    onSelect,
    children,
    ...rest
  }: Omit<HTMLAttributes<HTMLDivElement>, "children" | "onselect"> & {
    value: string;
    label?: string | undefined;
    keywords?: readonly string[] | undefined;
    disabled?: boolean | undefined;
    onSelect?: ((value: string) => void) | undefined;
    children?: Snippet<[ComboboxItemState]> | undefined;
  } = $props();
  const scope = getComboboxScope();
  let element: HTMLDivElement | undefined = $state();
  let text: string | undefined = $state();
  let registration: ComboboxRowRegistration | undefined = $state();
  const entry = $derived<ComboboxEntry>({
    value,
    label: label ?? text ?? value,
    ...(keywords === undefined ? {} : { keywords }),
    ...(disabled ? { disabled: true } : {}),
  });
  onMount(() => {
    if (label === undefined) text = element?.textContent?.trim() || undefined;
    registration = scope?.compound.register(entry, () => element);
  });
  $effect(() => {
    registration?.update(entry);
  });
  onDestroy(() => registration?.dispose());
  const view: ComboboxItemState = $derived.by(() => {
    scope?.track();
    return scope?.compound.itemState(value, disabled) ?? { selected: false, highlighted: false, disabled, maxReached: false };
  });
  const shown = $derived.by(() => {
    scope?.track();
    return scope === undefined || scope.compound.query() === "" || scope.compound.matches(entry);
  });
  setItemScope({ label: () => entry.label, selected: () => view.selected });
</script>

{#if shown}
  <div
    bind:this={element}
    role="option"
    id={registration?.id}
    data-part="option"
    data-value={value}
    aria-selected={view.selected ? "true" : "false"}
    data-selected={view.selected ? "" : undefined}
    data-highlighted={view.highlighted ? "" : undefined}
    aria-disabled={view.disabled ? "true" : undefined}
    data-disabled={view.disabled ? "" : undefined}
    {...rest}
    onpointermove={() => {
      if (scope === undefined || view.disabled) return;
      const index = scope.compound.visible().findIndex((row) => row.value === value);
      scope.compound.dispatch({ type: "highlight", value, index });
    }}
    onmousedown={(event) => event.preventDefault()}
    onclick={(event) => {
      if (!view.disabled) {
        scope?.compound.dispatch({ type: "toggle", value });
        onSelect?.(value);
      }
      chain(rest.onclick, event);
    }}
  >{@render children?.(view)}</div>
{/if}
