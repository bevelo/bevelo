<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PaginationChangeDetails, PrimitivePaginationApi, PrimitivePaginationOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One page button, as the `item` snippet receives it. */
  export interface PaginationPageState {
    readonly page: number;
    readonly current: boolean;
  }

  /** Props for `Pagination`. `page` is bindable. */
  export interface PaginationProps
    extends PrimitiveProps<
      PrimitivePaginationOptions,
      {
        /** Renders a page button's content; the page number when left out. */
        item?: Snippet<[PaginationPageState]> | undefined;
        /** Content of the first-page button. */
        firstLabel?: string | Snippet | undefined;
        /** Content of the previous-page button. */
        previousLabel?: string | Snippet | undefined;
        /** Content of the next-page button. */
        nextLabel?: string | Snippet | undefined;
        /** Content of the last-page button. */
        lastLabel?: string | Snippet | undefined;
        /** Content of a folded gap in the page list. */
        ellipsis?: string | Snippet | undefined;
        /** Total item count; with `pageSize` it derives the page count when `pageCount` is absent. */
        total?: number | undefined;
        /** Items per page, read with `total`. */
        pageSize?: number | undefined;
      },
      HTMLElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Pagination` on the headless path: the primitive
  // owns the page machine; `paginationRange` computes the folded page list;
  // Svelte owns the elements.
  import { paginationPrimitive, paginationRange } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  const LEADING = ["first", "previous"] as const;
  const TRAILING = ["next", "last"] as const;

  let {
    page = $bindable(),
    item,
    firstLabel = "First",
    previousLabel = "Previous",
    nextLabel = "Next",
    lastLabel = "Last",
    ellipsis = "…",
    total,
    pageSize = 10,
    ...rest
  }: PaginationProps = $props();

  const split = $derived(splitOptions(paginationPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(paginationPrimitive, () => {
    const report = split.options.onChange;
    const derived =
      split.options.pageCount === undefined && total !== undefined && pageSize > 0
        ? { pageCount: Math.max(1, Math.ceil(total / pageSize)) }
        : {};
    return {
      ...split.options,
      ...derived,
      page,
      onChange: (next: number, details: PaginationChangeDetails) => {
        report?.(next, details);
        if (!details.canceled) page = next;
      },
    };
  }, _uid);

  /** The primitive's api: the rendered `page`, `goTo` and `focusPage`. */
  export function api(): PrimitivePaginationApi {
    return handle.api;
  }

  const root = $derived(handle.part("root"));
  // The folded list reads the root part's state, not the machine's: the part
  // state carries the clamped page plus the resolved pageCount/siblingCount
  // copies, and the machine state has none of them.
  const rootState = $derived(root?.state as {
    page?: number;
    pageCount?: number;
    siblingCount?: number;
  } | undefined);
  const entries = $derived(
    paginationRange(
      rootState?.page ?? 1,
      rootState?.pageCount ?? 1,
      rootState?.siblingCount ?? 1,
    ),
  );
  const edges = $derived({ first: firstLabel, previous: previousLabel, next: nextLabel, last: lastLabel });
</script>

{#snippet content(value: string | Snippet)}{#if typeof value === "function"}{@render value()}{:else}{value}{/if}{/snippet}

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    <ul data-slot="pagination-list">
      {#each LEADING as direction}
        {@const part = handle.part(direction)}
        {#if part}<li data-slot="pagination-item"><svelte:element this={part.tag} {...partProps(part)}>{@render content(edges[direction])}</svelte:element></li>{/if}
      {/each}
      {#each entries as entry (entry.type === "page" ? "page:" + entry.page : "ellipsis:" + entry.side)}
        {#if entry.type === "page"}
          {@const part = handle.part("page", { scope: String(entry.page) })}
          {#if part}<li data-slot="pagination-item"><svelte:element this={part.tag} {...partProps(part)}>{#if item}{@render item({ page: entry.page, current: (part.state as unknown as { current?: boolean }).current === true })}{:else}{entry.page}{/if}</svelte:element></li>{/if}
        {:else}
          {@const part = handle.part("ellipsis", { scope: entry.side })}
          {#if part}<li data-slot="pagination-item"><svelte:element this={part.tag} {...partProps(part)}><span aria-hidden="true" data-ellipsis={entry.side}>{@render content(ellipsis)}</span></svelte:element></li>{/if}
        {/if}
      {/each}
      {#each TRAILING as direction}
        {@const part = handle.part(direction)}
        {#if part}<li data-slot="pagination-item"><svelte:element this={part.tag} {...partProps(part)}>{@render content(edges[direction])}</svelte:element></li>{/if}
      {/each}
    </ul>
  </svelte:element>
{/if}
