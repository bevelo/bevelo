<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveToggleGroupItem, PrimitiveToggleGroupOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One button, as the `item` snippet receives it. */
  export interface ToggleGroupItemState {
    readonly item: PrimitiveToggleGroupItem;
    readonly index: number;
    readonly pressed: boolean;
    readonly disabled: boolean;
  }

  /** Props for `ToggleGroup`. `value` is bindable. */
  export interface ToggleGroupProps
    extends PrimitiveProps<
      PrimitiveToggleGroupOptions,
      {
        /** Renders a button's content after its icon; the label text when left out. */
        item?: Snippet<[ToggleGroupItemState]> | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  import type { ChangeDetails } from "@bevelo/core";
  // The Svelte adapter for `ToggleGroup` on the headless path: the primitive
  // owns the selection machine and the roving tab stop; Svelte owns the row.
  // RTL needs the capture-phase interception: the machine's arrow table is LTR,
  // so in a right-to-left subtree the keys swap direction before it ever sees
  // them, and the adapter does the stepping itself.
  import { toggleGroupPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  const NO_ITEMS: readonly PrimitiveToggleGroupItem[] = [];
  const NO_VALUE: readonly string[] = [];

  let { value = $bindable(), item: itemSnippet, ...rest }: ToggleGroupProps = $props();

  const split = $derived(splitOptions(toggleGroupPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(toggleGroupPrimitive, () => {
    const report = split.options.onChange;
    return {
      ...split.options,
      value,
      defaultValue: split.options.defaultValue ?? NO_VALUE,
      items: split.options.items ?? NO_ITEMS,
      onChange: (next: string[], details: ChangeDetails) => {
        report?.(next, details as never);
        if (!details.canceled) value = next;
      },
    };
  }, _uid);

  const root = $derived(handle.part("root"));
  const rows = $derived(split.options.items ?? NO_ITEMS);

  // The primitive types an item's icon as opaque; the adapter renders it as a description list.
  function iconOf(item: PrimitiveToggleGroupItem): readonly Child[] {
    return (item.icon ?? []) as readonly Child[];
  }
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#each rows as item, index (item.value)}
      {@const address = { index }}
      {@const toggle = handle.part("toggle", address)}
      {@const icon = handle.part("icon", address)}
      {#if toggle}
        {@const state = toggle.state as unknown as { pressed: boolean; disabled: boolean }}
        <svelte:element this={toggle.tag} {...partProps(toggle)}>{#if icon && item.icon !== undefined && item.icon.length > 0}<svelte:element this={icon.tag} {...partProps(icon)}>{#each iconOf(item) as child}<Describe node={child} />{/each}</svelte:element>{/if}{#if itemSnippet}{@render itemSnippet({ item, index, pressed: state.pressed, disabled: state.disabled })}{:else}{item.label}{/if}</svelte:element>
      {/if}
    {/each}
  </svelte:element>
{/if}
