<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveVirtualListOptions } from "@bevelo/core";
  import type { VirtualListAlign, VirtualListVisibleRange } from "@bevelo/core/primitives/virtual-list";
  import type { PrimitiveProps } from "./props.js";

  /** What `renderRow` may return for one row: text, or a description of elements. */
  export type VirtualListRowContent = string | number | Child | readonly Child[] | null | undefined;

  /** What `api()` returns: DOM effects happen here, not in core. */
  export interface VirtualListApi {
    /** Scrolls so `index` sits at the start, centre or end of the viewport. */
    scrollToIndex(index: number, align?: VirtualListAlign): void;
    /** The window on screen right now. */
    visibleRange(): VirtualListVisibleRange;
  }

  /** Props for `VirtualList`. */
  export interface VirtualListProps
    extends PrimitiveProps<
      PrimitiveVirtualListOptions,
      {
        /** Renders a row's content from its index; wins over `renderRow`. */
        row?: Snippet<[number]> | undefined;
        /** Describes a row's content from its index; the index when left out. */
        renderRow?: ((index: number) => VirtualListRowContent) | undefined;
        /** Fills the empty state shown when `count` is 0. */
        empty?: Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `VirtualList` on the headless path: the primitive
  // owns the windowing machine; core's binding reports plain scroll facts;
  // Svelte owns the rows. Row content is the host's `row` snippet, or its
  // `renderRow` rendered through the description channel. `api()` reaches
  // `scrollToIndex` and `visibleRange` through `bind:this`.
  import { virtualListPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let { row, renderRow, empty, ...rest }: VirtualListProps = $props();

  const split = $derived(splitOptions(virtualListPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(virtualListPrimitive, () => split.options, _uid);

  /** The list's api: scroll a row into view, read the rendered window. */
  export function api(): VirtualListApi {
    return {
      scrollToIndex: (index, align) => {
        handle.api.scrollToIndex(index, align);
      },
      visibleRange: () => handle.api.visibleRange(),
    };
  }

  const root = $derived(handle.part("root"));
  const spacer = $derived(handle.part("spacer"));
  const emptyPart = $derived(handle.part("empty"));
  const windowState = $derived(handle.state as { start?: number; end?: number });
  const start = $derived(windowState.start ?? 0);
  const end = $derived(windowState.end ?? 0);
  const indices = $derived(Array.from({ length: Math.max(0, end - start) }, (_, i) => start + i));
</script>

{#snippet rowContent(index: number)}
  {@const content = renderRow !== undefined ? renderRow(index) : String(index)}
  {#if typeof content === "string" || typeof content === "number"}{content}{:else if Array.isArray(content)}{#each content as child}<Describe node={child} />{/each}{:else if content !== null && content !== undefined}<Describe node={content as Child} />{/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    {#each indices as index ("row:" + index)}
      {@const rowPart = handle.part("row", { index })}
      {#if rowPart}
        <svelte:element this={rowPart.tag} {...partProps(rowPart)}>{#if row}{@render row(index)}{:else}{@render rowContent(index)}{/if}</svelte:element>
      {/if}
    {/each}
    {#if spacer}<svelte:element this={spacer.tag} {...partProps(spacer)}></svelte:element>{/if}
    {#if emptyPart}<svelte:element this={emptyPart.tag} {...partProps(emptyPart)}>{#if empty}{@render empty()}{/if}</svelte:element>{/if}
  </svelte:element>
{/if}
