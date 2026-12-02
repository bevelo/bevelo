<script module lang="ts">
  import type { PrimitiveNumberInputOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `NumberInput`. `value` is bindable. */
  export interface NumberInputProps
    extends PrimitiveProps<PrimitiveNumberInputOptions, object, HTMLDivElement> {}
</script>

<script lang="ts">
  // The Svelte adapter for `NumberInput` on the headless path: the primitive
  // and its Core bindings own the step machine, press-and-hold repeat, and
  // focus restoration; Svelte owns the elements.
  import { numberInputPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import HiddenInput from "./hidden-input.svelte";

  let { value = $bindable(), ...rest }: NumberInputProps = $props();

  const split = $derived(splitOptions(numberInputPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(numberInputPrimitive, () => {
    const report = split.options.onChange ?? split.options.onValueChange;
    return {
      ...split.options,
      value,
      onChange: (next: number | undefined) => {
        value = next;
        report?.(next);
      },
      onValueChange: undefined,
    };
  }, _uid);

  const root = $derived(handle.part("root"));
  const group = $derived(handle.part("group"));
  const control = $derived(handle.part("control"));
  const decrement = $derived(handle.part("decrement"));
  const increment = $derived(handle.part("increment"));
  const input = $derived(handle.part("input"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#if group}<svelte:element this={group.tag} {...partProps(group)}>{#if control}<svelte:element this={control.tag} use:bindPartAction={{ handle, name: "control", revision: handle.revision }} {...partProps(control)}></svelte:element>{/if}{#if decrement}<svelte:element this={decrement.tag} use:bindPartAction={{ handle, name: "decrement", revision: handle.revision }} {...partProps(decrement)}></svelte:element>{/if}{#if increment}<svelte:element this={increment.tag} use:bindPartAction={{ handle, name: "increment", revision: handle.revision }} {...partProps(increment)}></svelte:element>{/if}</svelte:element>{/if}<HiddenInput part={input} {handle} /></svelte:element>
{/if}
