<script module lang="ts">
  import type { Snippet } from "svelte";
  import type { PrimitiveTreeGridOptions, TreeGridColumn, TreeItem } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One visible row, as the `item` and `cell` snippets receive it. */
  export interface TreeGridRowState {
    readonly id: string;
    readonly item: TreeItem;
    readonly level: number;
    readonly hasChildren: boolean;
    readonly expanded: boolean;
    readonly disabled: boolean;
    readonly selected: boolean;
    readonly tabStop: boolean;
  }

  /** One data cell, as the `cell` snippet receives it. */
  export interface TreeGridCellState {
    readonly row: TreeGridRowState;
    readonly column: TreeGridColumn;
    /** What the cell shows by default: `column.cell(item)`. */
    readonly value: ReturnType<NonNullable<TreeGridColumn["cell"]>> | undefined;
  }

  /** Props for `TreeGrid`. `expanded` and `selected` are bindable. */
  export interface TreeGridProps
    extends PrimitiveProps<
      PrimitiveTreeGridOptions,
      {
        /** Renders a row's label in the tree column; the item's label when left out. */
        item?: Snippet<[TreeGridRowState]> | undefined;
        /** Renders a data cell's content; the column's cell value when left out. */
        cell?: Snippet<[TreeGridCellState]> | undefined;
        /** Renders a column header's content; the header text when left out. */
        header?: Snippet<[TreeGridColumn]> | undefined;
      },
      HTMLTableElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `TreeGrid` on the headless path: the primitive owns
  // the expansion machine, the visible window and the keyboard contract;
  // Svelte owns the rows. Focus follows the machine: a prevented default on
  // keydown is the primitive saying the cursor moved, and the DOM probe puts
  // the ring on the row it names.
  import { treeGridPrimitive, treeGridColumns, treeGridCellValue } from "@bevelo/core";
  import { usePrimitive, partProps, bindPartAction, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let { expanded = $bindable(), selected = $bindable(), item, cell, header, ...rest }: TreeGridProps = $props();

  const split = $derived(splitOptions(treeGridPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(treeGridPrimitive, () => {
    const reportExpanded = split.options.onExpandedChange;
    const reportSelection = split.options.onChange ?? split.options.onSelectionChange;
    return {
      ...split.options,
      expanded,
      selected,
      onExpandedChange: (ids) => {
        expanded = ids;
        reportExpanded?.(ids);
      },
      onChange: (ids) => {
        selected = ids;
        reportSelection?.(ids);
      },
      onSelectionChange: undefined,
    };
  }, _uid);

  const root = $derived(handle.part("root"));
  const captionPart = $derived(handle.part("caption"));
  const head = $derived(handle.part("head"));
  const body = $derived(handle.part("body"));
  const emptyRow = $derived(handle.part("empty-row"));
  const emptyCell = $derived(handle.part("empty-cell"));
  const emptyStatus = $derived(handle.part("empty-status"));

  const effectiveColumns = $derived(treeGridColumns({ columns: split.options.columns ?? [] }));
  const dataColumns = $derived(effectiveColumns.slice(1));
  const captionText = $derived(String((captionPart?.state as { caption?: unknown } | undefined)?.caption ?? ""));
  const emptyText = $derived(String((emptyStatus?.state as { label?: unknown } | undefined)?.label ?? ""));

  const rowIds = $derived.by(() => {
    handle.revision;
    return handle.api.visibleIds();
  });
</script>

{#snippet cellValue(value: TreeGridCellState["value"])}
  {#if typeof value === "string"}{value}{:else if Array.isArray(value)}{#each value as child}<Describe node={child} />{/each}{/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    {#if captionPart}<svelte:element this={captionPart.tag} {...partProps(captionPart)}>{captionText}</svelte:element>{/if}
    {#if head}
      <svelte:element this={head.tag} {...partProps(head)}>
        <tr role="row">
          {#each effectiveColumns as column, index (column.id)}
            {@const columnPart = handle.part("column", { index })}
            {#if columnPart}<svelte:element this={columnPart.tag} {...partProps(columnPart)}>{#if header}{@render header(column)}{:else}{column.header}{/if}</svelte:element>{/if}
          {/each}
        </tr>
      </svelte:element>
    {/if}
    {#if body}
      <svelte:element this={body.tag} {...partProps(body)}>
        {#if rowIds.length === 0}
          {#if emptyRow}
            <svelte:element this={emptyRow.tag} {...partProps(emptyRow)}>
              {#if emptyCell}
                <svelte:element this={emptyCell.tag} {...partProps(emptyCell)}>
                  {#if emptyStatus}<svelte:element this={emptyStatus.tag} {...partProps(emptyStatus)}>{emptyText}</svelte:element>{/if}
                </svelte:element>
              {/if}
            </svelte:element>
          {/if}
        {:else}
          {#each rowIds as id, index (id)}
            {@const address = { index }}
            {@const row = handle.part("row", address)}
            {@const treeCell = handle.part("tree-cell", address)}
            {@const indentPart = handle.part("indent", address)}
            {@const toggle = handle.part("toggle", address)}
            {@const placeholder = handle.part("toggle-placeholder", address)}
            {#if row}
              {@const rowState = row.state as unknown as TreeGridRowState}
              <svelte:element this={row.tag} {...partProps(row)}>
                {#if treeCell}
                  <svelte:element this={treeCell.tag} {...partProps(treeCell)}>
                    {#if indentPart}
                      <svelte:element this={indentPart.tag} {...partProps(indentPart)}>
                        {#if toggle}<svelte:element this={toggle.tag} {...partProps(toggle)}></svelte:element>{/if}
                        {#if placeholder}<svelte:element this={placeholder.tag} {...partProps(placeholder)}></svelte:element>{/if}
                        {#if item}{@render item(rowState)}{:else}{rowState.item.label}{/if}
                      </svelte:element>
                    {/if}
                  </svelte:element>
                {/if}
                {#each dataColumns as column (column.id)}
                  {@const cellPart = handle.part("cell", { index, scope: column.id })}
                  {@const value = treeGridCellValue(column, rowState.item)}
                  {#if cellPart}
                    <svelte:element this={cellPart.tag} {...partProps(cellPart)}>{#if cell}{@render cell({ row: rowState, column, value })}{:else}{@render cellValue(value)}{/if}</svelte:element>
                  {/if}
                {/each}
              </svelte:element>
            {/if}
          {/each}
        {/if}
      </svelte:element>
    {/if}
  </svelte:element>
{/if}
