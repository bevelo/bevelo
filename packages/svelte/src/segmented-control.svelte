<script module lang="ts">
  import type { Snippet } from "svelte";
  import type { PrimitiveSegmentedControlItem, PrimitiveSegmentedControlOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One segment, as the `item` snippet receives it. */
  export interface SegmentedControlItemState {
    readonly item: PrimitiveSegmentedControlItem;
    readonly index: number;
    readonly checked: boolean;
    readonly disabled: boolean;
  }

  /** Props for `SegmentedControl`. `value` is bindable. */
  export interface SegmentedControlProps
    extends PrimitiveProps<
      PrimitiveSegmentedControlOptions,
      {
        /** Renders a segment's content; the label text when left out. */
        item?: Snippet<[SegmentedControlItemState]> | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `SegmentedControl` on the headless path: the
  // primitive owns the selection and the arrow-key machine (`directionForKey`
  // injected from @bevelo/dom, the RTL-aware probe); Svelte owns the row. A
  // prevented default on keydown is the machine saying it moved — the probe
  // puts focus on the active segment.
  import { segmentedControlPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  const NO_ITEMS: readonly PrimitiveSegmentedControlItem[] = [];

  let { value = $bindable(), item: itemSnippet, ...rest }: SegmentedControlProps = $props();

  const split = $derived(splitOptions(segmentedControlPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(segmentedControlPrimitive, () => {
    const report = split.options.onChange ?? split.options.onValueChange;
    return {
      ...split.options,
      value,
      defaultValue: split.options.defaultValue ?? "",
      items: split.options.items ?? NO_ITEMS,
      onChange: (next: string) => {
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
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>{#each rows as item, index (item.value)}{@const part = handle.part("control-item", { index })}{#if part}{@const state = part.state as unknown as { checked: boolean; disabled: boolean }}<svelte:element this={part.tag} {...partProps(part)}>{#if itemSnippet}{@render itemSnippet({ item, index, checked: state.checked, disabled: state.disabled })}{:else}{item.label}{/if}</svelte:element>{/if}{/each}</svelte:element>
{/if}
