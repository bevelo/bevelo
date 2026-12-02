<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PrimitiveSliderOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Slider`. `value` is bindable. */
  export interface SliderProps
    extends PrimitiveProps<
      PrimitiveSliderOptions,
      {
        /** The id of a form elsewhere in the page that the hidden carrier joins. */
        form?: string | undefined;
        /** Content inside the thumb; it receives the thumb's state (`value`, `percent`, ...). */
        thumb?: Snippet<[Record<string, unknown>]> | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Slider` on the headless path: the primitive owns
  // the step/keyboard machine; core's `bindSlider` turns pointer drags on the
  // root into value commits; Svelte owns the elements.
  import { sliderPrimitive } from "@bevelo/core";
  import type { PrimitiveSliderApi } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import HiddenInput from "./hidden-input.svelte";

  let { value = $bindable(), form, thumb: thumbContent, ...rest }: SliderProps = $props();

  const split = $derived(splitOptions(sliderPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(sliderPrimitive, () => {
    const report = split.options.onChange;
    return {
      ...split.options,
      value,
      onChange: (next: number) => {
        value = next;
        report?.(next);
      },
    };
  }, _uid);

  const root = $derived(handle.part("root"));
  const track = $derived(handle.part("track"));
  const fill = $derived(handle.part("fill"));
  let controlElement: HTMLElement | undefined = $state();

  /** The primitive's api plus `getValue` and `focus`. */
  export function api() {
    const kernel = handle.api as PrimitiveSliderApi;
    return {
      ...kernel,
      get value() {
        return kernel.value;
      },
      get dragging() {
        return kernel.dragging;
      },
      getValue: () => (handle.instance.get() as { value: number }).value,
      focus: () => controlElement?.focus(),
    };
  }

  const thumb = $derived(handle.part("thumb"));
  const input = $derived(handle.part("input"));
</script>

{#if root}
  <svelte:element this={root.tag} bind:this={controlElement} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>{#if track}<svelte:element this={track.tag} {...partProps(track)}>{#if fill}<svelte:element this={fill.tag} {...partProps(fill)}></svelte:element>{/if}</svelte:element>{/if}{#if thumb}<svelte:element this={thumb.tag} {...partProps(thumb)}>{#if thumbContent}{@render thumbContent((thumb.state ?? {}) as Record<string, unknown>)}{/if}</svelte:element>{/if}<HiddenInput part={input} {handle} extra={form === undefined ? undefined : { form }} /></svelte:element>
{/if}
