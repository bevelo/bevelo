<script module lang="ts">
  // @stable — follows semver.
  import type { PrimitiveSkeletonOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Skeleton`. */
  export interface SkeletonProps extends PrimitiveProps<PrimitiveSkeletonOptions, object, HTMLDivElement> {}
</script>

<script lang="ts">
  // The Svelte adapter for `Skeleton` on the headless path: the primitive owns
  // the shape and the line count; Svelte owns the elements.
  import { skeletonPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  let { ...rest }: SkeletonProps = $props();

  const split = $derived(splitOptions(skeletonPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(skeletonPrimitive, () => split.options, _uid);
  const root = $derived(handle.part("root"));
  const state = $derived(handle.state as { shape?: string; lines?: number });
  const count = $derived(state.shape === "text" ? (state.lines ?? 1) : 1);
  const indexes = $derived(count > 1 ? Array.from({ length: count }, (_, index) => index) : []);
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#each indexes as index (index)}{@const line = handle.part("line", { index })}{#if line}<svelte:element this={line.tag} {...partProps(line)}></svelte:element>{/if}{/each}</svelte:element>
{/if}
