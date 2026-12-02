<script module lang="ts">
  import type { Snippet } from "svelte";
  import type { PrimitiveSortableStrictOptions, SortableItem } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One row's part state, as the `item` snippet receives it. */
  export interface SortableRowState {
    readonly id: string;
    readonly index: number;
    readonly phase: "idle" | "pending" | "dragging" | "settling";
    readonly dragging: boolean;
    readonly travelling: boolean;
    readonly selected: boolean;
    readonly over: boolean;
    readonly tabbable: boolean;
  }

  /** Props for `Sortable`. `items` and `selectedIds` are bindable. */
  export interface SortableProps
    extends PrimitiveProps<
      PrimitiveSortableStrictOptions,
      {
        /** The rows in rendered order; a drop writes the new order back. */
        items?: readonly SortableItem[] | undefined;
        /** Reports the ids in their new order after a drop; another name for `onSortChange`. */
        onReorder?: ((ids: string[]) => void) | undefined;
        /** Lowercase spelling of `onReorder`. */
        onreorder?: ((ids: string[]) => void) | undefined;
        /** Renders a row's content inside its item part; the label text when left out. */
        item?: Snippet<[SortableItem, SortableRowState]> | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Sortable` on the headless path: the strict
  // primitive owns the drag machine; core's list binding owns the pointer
  // geometry; Svelte owns the rows. The facade is flat props over the strict
  // single-list composition.
  import { sortableStrictPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  let {
    items = $bindable([]),
    selectedIds = $bindable(),
    onReorder,
    onreorder,
    item: itemSnippet,
    ...rest
  }: SortableProps = $props();

  const split = $derived(splitOptions(sortableStrictPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(sortableStrictPrimitive, () => {
    const reportSort = split.options.onSortChange ?? onReorder ?? onreorder;
    const reportSelection = split.options.onSelectionChange;
    return {
      ...split.options,
      items: items.map((row) => row.id),
      onSortChange: (ids: string[]) => {
        const byId = new Map(items.map((row) => [row.id, row]));
        items = ids.flatMap((id) => byId.get(id) ?? []);
        reportSort?.(ids);
      },
      selectedIds,
      onSelectionChange: (ids: string[]) => {
        selectedIds = ids;
        reportSelection?.(ids);
      },
    };
  }, _uid);

  const root = $derived(handle.part("root"));
  const instructions = $derived(handle.part("instructions"));
  const announcer = $derived(handle.part("announcer"));
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    {#if instructions}<svelte:element this={instructions.tag} {...partProps(instructions)}></svelte:element>{/if}
    {#if announcer}<svelte:element this={announcer.tag} {...partProps(announcer)}></svelte:element>{/if}
    {#each items as row, index (row.id)}
      {@const itemPart = handle.part("item", { index })}
      {#if itemPart}<svelte:element this={itemPart.tag} {...partProps(itemPart)}>{#if itemSnippet}{@render itemSnippet(row, itemPart.state as unknown as SortableRowState)}{:else}{row.label}{/if}</svelte:element>{/if}
    {/each}
  </svelte:element>
{/if}
