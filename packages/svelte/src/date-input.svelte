<script module lang="ts">
  import type { Snippet } from "svelte";
  import type { PrimitiveDateInputOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `DateInput`. `value` is bindable. */
  export interface DateInputProps
    extends PrimitiveProps<
      PrimitiveDateInputOptions,
      {
        /** The picker button's content. */
        pickerIcon?: string | Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `DateInput` on the headless path: the primitive owns
  // the parse/validate machine; Svelte owns the field and the picker button.
  // `id` lands on the field, the remaining attributes on the root.
  import { dateInputPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import { bound } from "./bound.svelte.js";

  let { value = $bindable(), pickerIcon = "▾", id, ...rest }: DateInputProps = $props();

  const split = $derived(splitOptions(dateInputPrimitive, rest));
  const valueBound = bound(value);
  const _uid = $props.id();
  const handle = usePrimitive(dateInputPrimitive, () => {
    const report = split.options.onChange ?? split.options.onValueChange;
    return {
      ...split.options,
      value: valueBound.option(value),
      defaultValue: value ?? split.options.defaultValue,
      onChange: (next) => {
        valueBound.reported(next);
        value = next;
        report?.(next);
      },
      onValueChange: undefined,
    };
  }, _uid);

  const root = $derived(handle.part("root"));
  const input = $derived(handle.part("input"));
  const picker = $derived(handle.part("picker"));
  const pickerIconPart = $derived(handle.part("picker-icon"));
</script>

{#snippet icon()}
  {#if typeof pickerIcon === "function"}{@render pickerIcon()}{:else}{pickerIcon}{/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#if input}<svelte:element this={input.tag} {...partProps(input, id !== undefined ? { id } : {})}></svelte:element>{/if}{#if picker}<svelte:element this={picker.tag} {...partProps(picker)}>{#if pickerIconPart}<svelte:element this={pickerIconPart.tag} {...partProps(pickerIconPart)}>{@render icon()}</svelte:element>{:else}{@render icon()}{/if}</svelte:element>{/if}</svelte:element>
{/if}
