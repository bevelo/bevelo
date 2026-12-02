<script module lang="ts">
  // @stable — follows semver.
  import type { PrimitiveMeterOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Meter`. */
  export interface MeterProps extends PrimitiveProps<PrimitiveMeterOptions, object, HTMLDivElement> {}
</script>

<script lang="ts">
  // The Svelte adapter for `Meter` on the headless path: the primitive owns the
  // range, the clamp and the ARIA; Svelte owns the elements.
  import { meterPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  let { ...rest }: MeterProps = $props();

  const split = $derived(splitOptions(meterPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(meterPrimitive, () => split.options, _uid);
  const root = $derived(handle.part("root"));
  const labelPart = $derived(handle.part("label"));
  const track = $derived(handle.part("track"));
  const bar = $derived(handle.part("bar"));
  const state = $derived(handle.state as { label?: string });
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#if labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{state.label ?? ""}</svelte:element>{/if}{#if track}<svelte:element this={track.tag} {...partProps(track)}>{#if bar}<svelte:element this={bar.tag} {...partProps(bar)}></svelte:element>{/if}</svelte:element>{/if}</svelte:element>
{/if}
