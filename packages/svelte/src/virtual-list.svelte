<script lang="ts">
  // The Svelte adapter for `VirtualList` on the headless path: the primitive
  // owns the windowing machine; core's binding reports plain scroll facts;
  // Svelte owns the rows. Row content is the host's `renderRow`, rendered
  // through the description channel when it describes elements.
  import { virtualListPrimitive } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import { onDestroy } from "svelte";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let {
    count = 0, estimateSize = undefined, overscan = undefined,
    horizontal = undefined, label = "", renderRow = undefined,
    onscroll = undefined, onScroll = undefined, ...rest
  }: Record<string, unknown> & {
    renderRow?: (index: number) => unknown;
  } = $props();

  const _uid = $props.id();
  const handle = usePrimitive(virtualListPrimitive, () => ({
    count, estimateSize, overscan, horizontal, label,
    onScroll: onScroll ?? onscroll,
  } as never), _uid);

  const root = $derived(handle.part("root"));
  const spacer = $derived(handle.part("spacer"));
  const empty = $derived(handle.part("empty"));
  const state = $derived(handle.state as Record<string, unknown>);
  const start = $derived(Number(state["start"] ?? 0));
  const end = $derived(Number(state["end"] ?? 0));
  const indices = $derived(Array.from({ length: Math.max(0, end - start) }, (_, i) => start + i));
</script>

{#snippet rowContent(index: number)}
  {@const content = renderRow !== undefined ? (renderRow as (i: number) => unknown)(index) : String(index)}
  {#if typeof content === "string" || typeof content === "number"}{content}{:else if Array.isArray(content)}{#each content as child}<Describe node={child as Child} />{/each}{:else if content !== null && content !== undefined && typeof content === "object"}<Describe node={content as Child} />{/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>
    {#each indices as index ("row:" + index)}
      {@const row = handle.part("row", { index })}
      {#if row}
        <svelte:element this={row.tag} {...partProps(row)}>{@render rowContent(index)}</svelte:element>
      {/if}
    {/each}
    {#if spacer}<svelte:element this={spacer.tag} {...partProps(spacer)}></svelte:element>{/if}
    {#if empty}<svelte:element this={empty.tag} {...partProps(empty)}></svelte:element>{/if}
  </svelte:element>
{/if}
