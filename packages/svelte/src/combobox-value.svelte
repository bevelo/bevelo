<script module lang="ts">
  // @stable — follows semver.
</script>

<script lang="ts">
  // The selected labels as text, or the snippet's own rendering of them.
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";
  import { comboboxValueText } from "@bevelo/core";
  import { getComboboxScope } from "./combobox-compound.svelte.js";
  import type { ComboboxValueState } from "./combobox-compound.svelte.js";

  let {
    placeholder,
    maxLabels,
    getMoreLabel,
    children,
    ...rest
  }: Omit<HTMLAttributes<HTMLSpanElement>, "children"> & {
    placeholder?: string | undefined;
    maxLabels?: number | undefined;
    getMoreLabel?: ((count: number) => string) | undefined;
    children?: Snippet<[ComboboxValueState]> | undefined;
  } = $props();
  const scope = getComboboxScope();
  const view: ComboboxValueState = $derived.by(() => {
    scope?.track();
    const values = scope?.compound.values() ?? [];
    const labels = scope?.compound.labels() ?? [];
    return {
      value: scope?.compound.multiple() ? values : values[0],
      values,
      label: comboboxValueText(labels, maxLabels, getMoreLabel),
      labels,
      placeholder: values.length === 0,
    };
  });
</script>

<span data-part="value" {...rest}>{#if children}{@render children(view)}{:else if view.placeholder}{placeholder ?? ""}{:else}{view.label}{/if}</span>
