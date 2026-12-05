<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import { createDetails } from "@bevelo/core";
  import type {
    CheckboxGroupChangeReason,
    PrimitiveCheckboxGroupItem,
    PrimitiveCheckboxGroupOptions,
  } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `CheckboxGroup`. `value` is bindable. */
  export interface CheckboxGroupProps
    extends PrimitiveProps<
      PrimitiveCheckboxGroupOptions,
      {
        /** Renders a row's content inside its label part; the item's label when left out. */
        item?: Snippet<[PrimitiveCheckboxGroupItem]> | undefined;
        /** Checkboxes that join the group by their `value`, in place of `items`. */
        children?: Snippet | undefined;
        /** The ids a `parent` select-all checkbox among the children governs. */
        allValues?: readonly string[] | undefined;
        /** The field name each child checkbox submits under, unless it sets its own. */
        name?: string | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  import type { ChangeDetails } from "@bevelo/core";
  // The Svelte adapter for `CheckboxGroup` on the headless path: the primitive
  // owns the multi-select machine and the roving tab stop; Svelte owns the rows.
  // Focus follows the active id through the DOM probe.
  import {
    checkboxGroupParentState,
    checkboxGroupPrimitive,
    toggleCheckboxGroupAll,
    toggleCheckboxGroupId,
  } from "@bevelo/core";
  import { setContext } from "svelte";
  import { CHECKBOX_GROUP_SCOPE } from "./checkbox-group-scope.js";
  import type { CheckboxGroupScope } from "./checkbox-group-scope.js";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  const NO_ITEMS: readonly PrimitiveCheckboxGroupItem[] = [];

  let { value = $bindable(), item, children, allValues, name, ...rest }: CheckboxGroupProps = $props();

  const split = $derived(splitOptions(checkboxGroupPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(checkboxGroupPrimitive, () => {
    const report = split.options.onChange;
    return {
      ...split.options,
      value,
      onChange: (next: string[], details: ChangeDetails) => {
        report?.(next, details as never);
        if (!details.canceled) value = next;
      },
    };
  }, _uid);

  // The compound shape: checkboxes among the children join the group through
  // this scope instead of the primitive's items.
  const chosen = (): readonly string[] => value ?? split.options.defaultValue ?? [];
  const commit = (next: string[] | undefined): void => {
    if (next === undefined || split.options.disabled === true) return;
    const details = createDetails<CheckboxGroupChangeReason>({ reason: "press" });
    split.options.onChange?.(next, details);
    if (!details.canceled) value = next;
  };
  setContext<CheckboxGroupScope>(CHECKBOX_GROUP_SCOPE, {
    isChecked: (id) => chosen().includes(id),
    parentState: () => checkboxGroupParentState(chosen(), allValues ?? []),
    toggle: (id) => commit(toggleCheckboxGroupId(chosen(), id)),
    toggleAll: () => commit(toggleCheckboxGroupAll(chosen(), allValues ?? [])),
    disabled: () => split.options.disabled === true,
    name: () => name,
  });

  const root = $derived(handle.part("root"));
  const rows = $derived(split.options.items ?? NO_ITEMS);
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {@render children?.()}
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
