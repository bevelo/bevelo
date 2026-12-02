<script module lang="ts">
  import type { Snippet } from "svelte";
  import type { PrimitiveCheckboxGroupItem, PrimitiveCheckboxGroupOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `CheckboxGroup`. `value` is bindable. */
  export interface CheckboxGroupProps
    extends PrimitiveProps<
      PrimitiveCheckboxGroupOptions,
      {
        /** Renders a row's content inside its label part; the item's label when left out. */
        item?: Snippet<[PrimitiveCheckboxGroupItem]> | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `CheckboxGroup` on the headless path: the primitive
  // owns the multi-select machine and the roving tab stop; Svelte owns the rows.
  // Focus follows the active id through the DOM probe.
  import { checkboxGroupPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  const NO_ITEMS: readonly PrimitiveCheckboxGroupItem[] = [];

  let { value = $bindable(), item, ...rest }: CheckboxGroupProps = $props();

  const split = $derived(splitOptions(checkboxGroupPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(checkboxGroupPrimitive, () => {
    const report = split.options.onChange ?? split.options.onValueChange;
    return {
      ...split.options,
      value,
      onChange: (next: string[]) => {
        value = next;
        report?.(next);
      },
      onValueChange: undefined,
    };
  }, _uid);

  const root = $derived(handle.part("root"));
  const rows = $derived(split.options.items ?? NO_ITEMS);
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    {#each rows as row, index (row.id)}
      {@const address = { index }}
      {@const itemPart = handle.part("item", address)}
      {@const control = handle.part("checkbox", address)}
      {@const mark = handle.part("indicator", address)}
      {@const text = handle.part("label", address)}
      {@const description = handle.part("description", address)}
      {#if itemPart}<svelte:element this={itemPart.tag} {...partProps(itemPart)}>{#if control}<svelte:element this={control.tag} {...partProps(control)}>{#if mark}<svelte:element this={mark.tag} {...partProps(mark)}></svelte:element>{/if}</svelte:element>{/if}{#if text}<svelte:element this={text.tag} {...partProps(text)}>{#if item}{@render item(row)}{:else}{row.label}{/if}</svelte:element>{/if}{#if description}<svelte:element this={description.tag} {...partProps(description)}>{row.description}</svelte:element>{/if}</svelte:element>{/if}
    {/each}
  </svelte:element>
{/if}
