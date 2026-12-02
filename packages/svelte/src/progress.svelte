<script lang="ts">
  // The Svelte adapter for `Progress` on the headless path: the primitive owns
  // the range, the clamp and the ARIA; Svelte owns the elements. The composition
  // is the React one's: label, then track with the bar inside it, then the
  // readout.
  import { progressPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps } from "./headless.svelte.js";

  let {
    value = undefined,
    min = undefined,
    max = undefined,
    label = undefined,
    valueText = undefined,
    showValue = undefined,
    showLabel = undefined,
    ...rest
  }: {
    value?: number;
    min?: number;
    max?: number;
    label?: string;
    valueText?: string;
    showValue?: boolean;
    showLabel?: boolean;
    [key: string]: unknown;
  } = $props();

  const _uid = $props.id();
  const handle = usePrimitive(progressPrimitive, () => ({
    value, min, max, label, valueText, showValue, showLabel,
  }), _uid);

  const root = $derived(handle.part("root"));
  const labelPart = $derived(handle.part("label"));
  const track = $derived(handle.part("track"));
  const bar = $derived(handle.part("bar"));
  const valuePart = $derived(handle.part("value"));
  const state = $derived(handle.state as { label?: string; shown?: string });
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>{#if labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{state.label ?? "Progress"}</svelte:element>{/if}{#if track}<svelte:element this={track.tag} {...partProps(track)}>{#if bar}<svelte:element this={bar.tag} {...partProps(bar)}></svelte:element>{/if}</svelte:element>{/if}{#if valuePart}<svelte:element this={valuePart.tag} {...partProps(valuePart)}>{state.shown ?? ""}</svelte:element>{/if}</svelte:element>
{/if}
