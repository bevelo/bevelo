<script lang="ts">
  // The Svelte adapter for `Slider` on the headless path: the primitive owns
  // the step/keyboard machine; core's `bindSlider` turns pointer drags on the
  // root into value commits; Svelte owns the elements.
  import { sliderPrimitive } from "@ui-kit/core";
  import { bindSlider } from "@ui-kit/core";
  import type { PrimitiveSliderApi } from "@ui-kit/core";
  import { onDestroy } from "svelte";
  import { usePrimitive, partProps } from "./headless.svelte";
  import HiddenInput from "./hidden-input.svelte";

  let {
    min = undefined, max = undefined, step = undefined,
    value = undefined, defaultValue = undefined,
    disabled = undefined, readOnly = undefined, invalid = undefined,
    orientation = undefined, label = undefined, labelledBy = undefined, name = undefined,
    onchange = undefined, onvaluechange = undefined,
    onChange = undefined, onValueChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const handle = usePrimitive(sliderPrimitive, () => ({
    min, max, step, value, defaultValue, disabled, readOnly, invalid,
    orientation, label, labelledBy, name,
    onChange: onChange ?? onchange,
    onValueChange: onValueChange ?? onvaluechange,
  } as never));

  let rootNode = $state<HTMLElement | null>(null);
  let release: (() => void) | null = null;

  $effect(() => {
    if (rootNode !== null && release === null) {
      release = bindSlider(rootNode, handle.api as unknown as PrimitiveSliderApi) as unknown as () => void;
    }
  });

  onDestroy(() => {
    release?.();
    release = null;
  });

  const root = $derived(handle.part("root"));
  const track = $derived(handle.part("track"));
  const fill = $derived(handle.part("fill"));
  const thumb = $derived(handle.part("thumb"));
  const input = $derived(handle.part("input") as never);
</script>

{#if root}
  <svelte:element this={root.tag} bind:this={rootNode} {...partProps(root, rest)}>{#if track}<svelte:element this={track.tag} {...partProps(track)}>{#if fill}<svelte:element this={fill.tag} {...partProps(fill)}></svelte:element>{/if}</svelte:element>{/if}{#if thumb}<svelte:element this={thumb.tag} {...partProps(thumb)}></svelte:element>{/if}<HiddenInput part={input} /></svelte:element>
{/if}
