<script lang="ts">
  // Strict virtual-list proof on Svelte: Svelte owns the elements, `usePrimitive`
  // + `bindPartAction` binds Core's viewport listener, and the primitive owns windowing.
  import { virtualListPrimitive } from "@bevelo/core/primitives/virtual-list";
  import { bindPartAction, partProps, usePrimitive } from "./headless.svelte.js";

  let {
    count,
    itemSize = 32,
    overscan = 3,
    height = 300,
    label = "",
    renderRow,
  }: {
    count: number;
    itemSize?: number;
    overscan?: number;
    height?: number;
    label?: string;
    renderRow?: (index: number) => unknown;
  } = $props();

  const _uid = $props.id();
  const handle = usePrimitive(virtualListPrimitive as never, () => ({
    count,
    itemSize,
    overscan,
    height,
    label,
  }), _uid);

  const root = $derived(handle.part("root"));
  const spacer = $derived(handle.part("spacer"));
  const empty = $derived(handle.part("empty"));
  const state = $derived(handle.state as { start: number; end: number });
  const indices = $derived(
    Array.from({ length: Math.max(0, state.end - state.start) }, (_, i) => state.start + i),
  );

  function rowContent(index: number): unknown {
    if (renderRow === undefined) return `Row ${index}`;
    const content = renderRow(index);
    return Array.isArray(content) ? content.join("") : content;
  }
</script>

{#if root}
  <svelte:element
    this={root.tag}
    use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }}
    {...partProps(root)}
  >
    {#each indices as index (index)}
      {@const row = handle.part("row", { index })}
      {#if row}
        <svelte:element this={row.tag} {...partProps(row)}>
          <slot name="row" {index}>{rowContent(index)}</slot>
        </svelte:element>
      {/if}
    {/each}
    {#if spacer}<svelte:element this={spacer.tag} {...partProps(spacer)}></svelte:element>{/if}
    {#if empty}<svelte:element this={empty.tag} {...partProps(empty)}><slot name="empty" /></svelte:element>{/if}
  </svelte:element>
{/if}
