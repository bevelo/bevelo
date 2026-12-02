<script module lang="ts">
  // @stable — follows semver.
  import type { PrimitiveProgressOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Progress`. */
  export interface ProgressProps extends PrimitiveProps<PrimitiveProgressOptions, object, HTMLDivElement> {}
</script>

<script lang="ts">
  // The Svelte adapter for `Progress` on the headless path: the primitive owns
  // the range, the clamp and the ARIA; Svelte owns the elements: label, then
  // track with the bar inside it, then the readout.
  import { progressPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  let { ...rest }: ProgressProps = $props();

  const split = $derived(splitOptions(progressPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(progressPrimitive, () => split.options, _uid);

  const root = $derived(handle.part("root"));
  const labelPart = $derived(handle.part("label"));
  const track = $derived(handle.part("track"));
  const bar = $derived(handle.part("bar"));
  const valuePart = $derived(handle.part("value"));
  const state = $derived(handle.state as { label?: string; shown?: string });
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#if labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{state.label ?? ""}</svelte:element>{/if}{#if track}<svelte:element this={track.tag} {...partProps(track)}>{#if bar}<svelte:element this={bar.tag} {...partProps(bar)}></svelte:element>{/if}</svelte:element>{/if}{#if valuePart}<svelte:element this={valuePart.tag} {...partProps(valuePart)}>{state.shown ?? ""}</svelte:element>{/if}</svelte:element>
{/if}
