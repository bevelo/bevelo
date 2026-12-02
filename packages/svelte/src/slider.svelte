<script module lang="ts">
  import type { PrimitiveSliderOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Slider`. `value` is bindable. */
  export interface SliderProps extends PrimitiveProps<PrimitiveSliderOptions, object, HTMLDivElement> {}
</script>

<script lang="ts">
  // The Svelte adapter for `Slider` on the headless path: the primitive owns
  // the step/keyboard machine; core's `bindSlider` turns pointer drags on the
  // root into value commits; Svelte owns the elements.
  import { sliderPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import HiddenInput from "./hidden-input.svelte";

  let { value = $bindable(), ...rest }: SliderProps = $props();

  const split = $derived(splitOptions(sliderPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(sliderPrimitive, () => {
    const report = split.options.onChange ?? split.options.onValueChange;
    return {
      ...split.options,
      value,
      onChange: (next: number) => {
        value = next;
        report?.(next);
      },
      onValueChange: undefined,
    };
  }, _uid);

  const root = $derived(handle.part("root"));
  const track = $derived(handle.part("track"));
  const fill = $derived(handle.part("fill"));
  const thumb = $derived(handle.part("thumb"));
  const input = $derived(handle.part("input"));
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>{#if track}<svelte:element this={track.tag} {...partProps(track)}>{#if fill}<svelte:element this={fill.tag} {...partProps(fill)}></svelte:element>{/if}</svelte:element>{/if}{#if thumb}<svelte:element this={thumb.tag} {...partProps(thumb)}></svelte:element>{/if}<HiddenInput part={input} {handle} /></svelte:element>
{/if}
