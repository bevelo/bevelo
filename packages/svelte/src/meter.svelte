<script lang="ts">
  // The Svelte adapter for `Meter` on the headless path: the primitive owns the
  // range, the clamp and the ARIA; Svelte owns the elements.
  import { meterPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps } from "./headless.svelte.js";

  let {
    value = undefined, min = undefined, max = undefined, low = undefined,
    high = undefined, optimum = undefined, label = undefined, valueText = undefined,
    showLabel = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(meterPrimitive, () => ({
    value, min, max, low, high, optimum, label, valueText, showLabel,
  } as never), _uid);
  const root = $derived(handle.part("root"));
  const labelPart = $derived(handle.part("label"));
  const track = $derived(handle.part("track"));
  const bar = $derived(handle.part("bar"));
  const state = $derived(handle.state as { label?: string });
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>{#if labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{state.label ?? "Meter"}</svelte:element>{/if}{#if track}<svelte:element this={track.tag} {...partProps(track)}>{#if bar}<svelte:element this={bar.tag} {...partProps(bar)}></svelte:element>{/if}</svelte:element>{/if}</svelte:element>
{/if}
