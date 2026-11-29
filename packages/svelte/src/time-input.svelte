<script lang="ts">
  // The Svelte adapter for `TimeInput` on the headless path: the primitive owns
  // the segment machines; Svelte owns the elements — one field, or hour,
  // separator, minute.
  import { timeInputPrimitive } from "@ui-kit/core";
  import { usePrimitive, partProps } from "./headless.svelte";

  let {
    value = undefined, defaultValue = undefined, minuteStep = undefined,
    disabled = undefined, readOnly = undefined, label = undefined,
    hour12 = undefined, singleField = undefined,
    onchange = undefined, onvaluechange = undefined,
    onChange = undefined, onValueChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const handle = usePrimitive(timeInputPrimitive, () => ({
    value, defaultValue, minuteStep, disabled, readOnly, label, hour12, singleField,
    onChange: onChange ?? onchange,
    onValueChange: onValueChange ?? onvaluechange,
  } as never));

  const root = $derived(handle.part("root"));
  const state = $derived(handle.state as { singleField?: boolean });
  const input = $derived(handle.part("input"));
  const hour = $derived(handle.part("input-segment", { index: 0 }));
  const minute = $derived(handle.part("input-segment", { index: 1 }));
  const separator = $derived(handle.part("separator"));
</script>

{#if root}
  {#if state.singleField === true}
    <svelte:element this={root.tag} {...partProps(root, rest)}>{#if input}<svelte:element this={input.tag} {...partProps(input)}></svelte:element>{/if}</svelte:element>
  {:else}
    <svelte:element this={root.tag} {...partProps(root, rest)}>{#if hour}<svelte:element this={hour.tag} {...partProps(hour)}></svelte:element>{/if}{#if separator}<svelte:element this={separator.tag} {...partProps(separator)}>:</svelte:element>{/if}{#if minute}<svelte:element this={minute.tag} {...partProps(minute)}></svelte:element>{/if}</svelte:element>
  {/if}
{/if}
