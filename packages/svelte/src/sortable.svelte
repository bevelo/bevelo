<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { AttrValue, PrimitiveSortableStrictCommit, PrimitiveSortableStrictItemPartState, PrimitiveSortableStrictOptions, SortableItem } from "@bevelo/core";
  import type { PreviewStrategy } from "@bevelo/dnd/dom";
  import type { PrimitiveProps } from "./props.js";

  /** One row's part state, as the `item` snippet receives it. */
  export type SortableRowState = Omit<PrimitiveSortableStrictItemPartState, "id"> & { readonly id: string };

  /** Row data visible to a custom renderer. Extra host fields are available as unknown values. */
  export type SortableRowItem = SortableItem & { readonly [key: string]: unknown };

  /** Rendering helpers the facade derives for one row. */
  export interface SortableRowRenderContext {
    /** Spread these props on the row's handle element when `handleOnly` is used. */
    readonly handleProps: Readonly<Record<string, AttrValue>>;
  }

  /** The generated row element's class, fixed or derived from its item. */
  export type SortableItemClassName<Item extends SortableItem = SortableItem> =
    | string
    | ((item: Item) => string | undefined);

  /** Props for `Sortable`. `items` and `selectedIds` are bindable. */
  export interface SortableProps
    extends PrimitiveProps<
      Omit<PrimitiveSortableStrictOptions<PreviewStrategy>, "onSortChange" | "onSortCommit">,
      {
        /** The rows in rendered order; a drop writes the new order back. */
        items?: readonly SortableItem[] | undefined;
        /** Reports the ids in their new order and the rows that moved after a drop. */
        onReorder?: ((ids: string[], activeIds: readonly string[]) => void) | undefined;
        /** Renders a row's content inside its item part; the label text when left out. */
        item?: Snippet<[SortableRowItem, SortableRowState, SortableRowRenderContext]> | undefined;
        /** The generated row element's class. */
        itemClassName?: SortableItemClassName | undefined;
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
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  let {
    items = $bindable([]),
    selectedIds = $bindable(),
    onReorder,
    item: itemSnippet,
    itemClassName,
    ...rest
  }: SortableProps = $props();

  const split = $derived(splitOptions(sortableStrictPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(sortableStrictPrimitive, () => {
    const reportSort = onReorder;
    const reportSelection = split.options.onSelectionChange;
    return {
      ...split.options,
      items: items.map((row) => row.id),
      itemLabel: (id: string) =>
        (split.options.itemLabel as ((value: string) => string) | undefined)?.(id) ??
        items.find((row) => row.id === id)?.label ??
        id,
      onSortCommit: ({ ids, activeIds }: PrimitiveSortableStrictCommit) => {
        const byId = new Map(items.map((row) => [row.id, row]));
        items = ids.flatMap((id) => byId.get(id) ?? []);
        reportSort?.(ids, activeIds);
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
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>
    {#if instructions}<svelte:element this={instructions.tag} {...partProps(instructions)}>{(instructions.state as { text?: string }).text ?? ""}</svelte:element>{/if}
    {#if announcer}<svelte:element this={announcer.tag} {...partProps(announcer)}></svelte:element>{/if}
    {#each items as row (row.id)}
      {@const itemPart = handle.part("item", { id: row.id })}
      {@const handlePart = handle.part("handle", { id: row.id })}
      {@const itemClass = typeof itemClassName === "function" ? itemClassName(row) : itemClassName}
      {#if itemPart}<svelte:element this={itemPart.tag} {...partProps(itemPart, itemClass === undefined ? {} : { class: itemClass })}>{#if itemSnippet}{@render itemSnippet(row as SortableRowItem, itemPart.state as unknown as SortableRowState, { handleProps: handlePart?.attrs ?? {} })}{:else}{row.label}{/if}</svelte:element>{/if}
    {/each}
  </svelte:element>
{/if}
