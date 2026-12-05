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
        /** Content inside each thumb; it receives the thumb's state (`index`, `thumbValue`, `percent`, ...). */
        thumb?: Snippet<[Record<string, unknown>]> | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Slider`: a group around one thumb, or several for
  // a range. Each thumb holds the native range input that takes focus; the
  // primitive and core's bindings own the value, the keys and the drag.
  // Svelte renders the control, the track, the fill, one thumb per value and
  // the hidden form input.
  import { sliderPrimitive } from "@bevelo/core";
  import type { PrimitiveSliderApi, SliderChangeDetails, SliderValue } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  let { value = $bindable(), thumb: thumbContent, ...rest }: SliderProps = $props();

  const split = $derived(splitOptions(sliderPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(sliderPrimitive, () => {
    const report = split.options.onChange;
    return {
      ...split.options,
      value,
      onChange: (next: SliderValue, details: SliderChangeDetails) => {
        report?.(next, details);
        if (!details.canceled) {
          value = next;
        }
      },
    };
  }, _uid);

  const kernel = handle.api as PrimitiveSliderApi;
  const root = $derived(handle.part("root"));
  const control = $derived(handle.part("control"));
  const track = $derived(handle.part("track"));
  const fill = $derived(handle.part("fill"));
  const input = $derived(handle.part("input"));
  const thumbs = $derived.by(() => {
    void root;
    const current = kernel.value;
    const count = Array.isArray(current) ? Math.max(1, current.length) : 1;
    return Array.from({ length: count }, (_, index) => ({
      thumb: handle.part("thumb", index),
      input: handle.part("thumb-input", index),
    }));
  });

  /** The primitive's api plus `focus(thumb)`. */
  export function api() {
    return Object.assign(Object.create(kernel) as object, {
      focus: (thumb = 0) => {
        const id = handle.part("thumb-input", thumb)?.attrs["id"];
        if (typeof id === "string") {
          document.getElementById(id)?.focus();
        }
      },
    }) as PrimitiveSliderApi & { focus(thumb?: number): void };
  }
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#if control}<svelte:element this={control.tag} {...partProps(control)}>{#if track}<svelte:element this={track.tag} {...partProps(track)}>{#if fill}<svelte:element this={fill.tag} {...partProps(fill)}></svelte:element>{/if}{#each thumbs as entry, index (index)}{#if entry.thumb}<svelte:element this={entry.thumb.tag} {...partProps(entry.thumb)}>{#if thumbContent}{@render thumbContent((entry.thumb.state ?? {}) as Record<string, unknown>)}{/if}{#if entry.input}<svelte:element this={entry.input.tag} {...partProps(entry.input)}></svelte:element>{/if}</svelte:element>{/if}{/each}</svelte:element>{/if}</svelte:element>{/if}{#if input}<svelte:element this={input.tag} {...partProps(input)}></svelte:element>{/if}</svelte:element>
{/if}
