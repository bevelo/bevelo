<script lang="ts">
  // The Svelte adapter for `NumberInput` on the headless path: the primitive
  // and its Core bindings own the step machine, press-and-hold repeat, and
  // focus restoration; Svelte owns the elements.
  import { numberInputPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte.js";
  import HiddenInput from "./hidden-input.svelte";

  let {
    value = undefined, defaultValue = undefined, min = undefined, max = undefined,
    step = undefined, precision = undefined, disabled = undefined, readOnly = undefined,
    label = undefined, name = undefined, format = undefined, parse = undefined,
    onchange = undefined, onvaluechange = undefined,
    onChange = undefined, onValueChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(numberInputPrimitive, () => ({
    value, defaultValue, min, max, step, precision, disabled, readOnly, label,
    name, format, parse,
    onChange: onChange ?? onchange,
    onValueChange: onValueChange ?? onvaluechange,
  } as never), _uid);

  const root = $derived(handle.part("root"));
  const group = $derived(handle.part("group"));
  const control = $derived(handle.part("control"));
  const decrement = $derived(handle.part("decrement"));
  const increment = $derived(handle.part("increment"));
  const input = $derived(handle.part("input") as never);
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>{#if group}<svelte:element this={group.tag} {...partProps(group)}>{#if control}<svelte:element this={control.tag} use:bindPartAction={{ handle: handle as never, name: "control", revision: handle.revision }} {...partProps(control)}></svelte:element>{/if}{#if decrement}<svelte:element this={decrement.tag} use:bindPartAction={{ handle: handle as never, name: "decrement", revision: handle.revision }} {...partProps(decrement)}></svelte:element>{/if}{#if increment}<svelte:element this={increment.tag} use:bindPartAction={{ handle: handle as never, name: "increment", revision: handle.revision }} {...partProps(increment)}></svelte:element>{/if}</svelte:element>{/if}<HiddenInput part={input} handle={handle as never} /></svelte:element>
{/if}
