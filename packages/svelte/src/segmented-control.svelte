<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type {
    PrimitiveSegmentedControlApi,
    PrimitiveSegmentedControlItem,
    PrimitiveSegmentedControlOptions,
  } from "@bevelo/core";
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
        /** Renders the measured sliding indicator after the segments. */
        indicator?: boolean | undefined;
      },
      HTMLDivElement
    > {}

  /** The primitive's api plus `setValue`, returned by the instance's `api()`. */
  export type SegmentedControlApi = PrimitiveSegmentedControlApi & {
    setValue(value: string | null): void;
  };
</script>

<script lang="ts">
  // The Svelte adapter for `SegmentedControl` on the headless path: the
  // primitive owns the selection and the arrow-key machine (`directionForKey`
  // injected from @bevelo/dom, the RTL-aware probe); Svelte owns the row. A
  // prevented default on keydown is the machine saying it moved — the probe
  // puts focus on the active segment.
  import { bindSegmentedIndicator, segmentedControlPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  const NO_ITEMS: readonly PrimitiveSegmentedControlItem[] = [];

  let { value = $bindable(), item: itemSnippet, indicator = false, ...rest }: SegmentedControlProps = $props();

  function measured(element: HTMLElement): { destroy(): void } {
    return { destroy: bindSegmentedIndicator(element) };
  }

  const split = $derived(splitOptions(segmentedControlPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(segmentedControlPrimitive, () => {
    const report = split.options.onChange;
    return {
      ...split.options,
      value,
      defaultValue: split.options.defaultValue ?? "",
      items: split.options.items ?? NO_ITEMS,
      onChange: (...args: Parameters<NonNullable<typeof report>>) => {
        value = args[0];
        report?.(...args);
      },
    };
  }, _uid);

  /** The primitive's api, plus `setValue`, which selects as a click would. */
  export function api(): SegmentedControlApi {
    return Object.assign(Object.create(handle.api) as PrimitiveSegmentedControlApi, {
      setValue: (next: string | null) => handle.api.select(next ?? ""),
    });
  }

  const root = $derived(handle.part("root"));
  // The hidden input a named control submits; nothing without a name.
  const carrier = $derived(handle.part("input"));
  const rows = $derived(split.options.items ?? NO_ITEMS);
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#each rows as item, index (item.value)}{@const part = handle.part("control-item", { index })}{#if part}{@const state = part.state as unknown as { checked: boolean; disabled: boolean }}<svelte:element this={part.tag} {...partProps(part)}>{#if itemSnippet}{@render itemSnippet({ item, index, checked: state.checked, disabled: state.disabled })}{:else}{item.label}{/if}</svelte:element>{/if}{/each}{#if indicator}<span use:measured data-slot="segmented-control-indicator" data-part="indicator" aria-hidden="true"></span>{/if}{#if carrier}<svelte:element this={carrier.tag} {...partProps(carrier)}></svelte:element>{/if}</svelte:element>
{/if}
