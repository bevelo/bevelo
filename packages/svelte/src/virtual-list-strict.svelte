<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";

  /** Props for the strict virtual list. */
  export interface StrictVirtualListProps {
    /** Items in the data set. */
    count: number;
    /** Height of one row, in pixels. */
    itemSize?: number | undefined;
    /** Extra rows rendered above and below the viewport. */
    overscan?: number | undefined;
    /** Height of the scroller, in pixels. */
    height?: number | undefined;
    /** Accessible name for the list. */
    label?: string | undefined;
    /** Text for a row from its index; `Row <index>` when left out. */
    renderRow?: ((index: number) => unknown) | undefined;
    /** Renders a row's content from its index; wins over `renderRow`. */
    row?: Snippet<[number]> | undefined;
    /** Fills the empty state shown when `count` is 0. */
    empty?: Snippet | undefined;
  }
</script>

<script lang="ts">
  // Strict virtual list for Svelte: Svelte owns the elements, `usePrimitive`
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
    row,
    empty,
  }: StrictVirtualListProps = $props();

  const _uid = $props.id();
  const handle = usePrimitive(virtualListPrimitive, () => ({
    count,
    itemSize,
    overscan,
    height,
    label,
  }), _uid);

  const root = $derived(handle.part("root"));
  const spacer = $derived(handle.part("spacer"));
  const emptyPart = $derived(handle.part("empty"));
  const windowState = $derived(handle.state as { start: number; end: number });
  const indices = $derived(
    Array.from({ length: Math.max(0, windowState.end - windowState.start) }, (_, i) => windowState.start + i),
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
    use:bindPartAction={{ handle, name: "root", revision: handle.revision }}
    {...partProps(root)}
  >
    {#each indices as index (index)}
      {@const rowPart = handle.part("row", { index })}
      {#if rowPart}
        <svelte:element this={rowPart.tag} {...partProps(rowPart)}>
          {#if row}{@render row(index)}{:else}{rowContent(index)}{/if}
        </svelte:element>
      {/if}
    {/each}
    {#if spacer}<svelte:element this={spacer.tag} {...partProps(spacer)}></svelte:element>{/if}
    {#if emptyPart}<svelte:element this={emptyPart.tag} {...partProps(emptyPart)}>{#if empty}{@render empty()}{/if}</svelte:element>{/if}
  </svelte:element>
{/if}
