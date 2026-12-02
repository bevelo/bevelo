<script lang="ts">
  // The Svelte adapter for `Skeleton` on the headless path: the primitive owns
  // the shape and the line count; Svelte owns the elements.
  import { skeletonPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps } from "./headless.svelte.js";

  let {
    shape = undefined, lines = undefined, width = undefined, height = undefined,
    animated = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(skeletonPrimitive, () => ({
    shape, lines, width, height, animated,
  } as never), _uid);
  const root = $derived(handle.part("root"));
  const state = $derived(handle.state as { shape?: string; lines?: number });
  const count = $derived(state.shape === "text" ? (state.lines ?? 1) : 1);
  const indexes = $derived(count > 1 ? Array.from({ length: count }, (_, index) => index) : []);
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>{#each indexes as index (index)}{@const line = handle.part("line", { index })}{#if line}<svelte:element this={line.tag} {...partProps(line)}></svelte:element>{/if}{/each}</svelte:element>
{/if}
