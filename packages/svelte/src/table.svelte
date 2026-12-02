<script module lang="ts">
  import type { Snippet } from "svelte";
  import type { PrimitiveTableOptions, TableCell, TableColumn, TableRow } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One body cell, as the `cell` snippet receives it. */
  export interface TableCellState {
    readonly row: TableRow;
    readonly column: TableColumn;
    /** What the cell shows by default: `column.cell(row)` or `row.cells[columnIndex]`. */
    readonly value: TableCell | undefined;
    readonly rowIndex: number;
    readonly columnIndex: number;
  }

  /** Props for `Table`. `selected`, `sortedBy` and `sortDirection` are bindable. */
  export interface TableProps
    extends PrimitiveProps<
      PrimitiveTableOptions,
      {
        /** Renders a body cell's content; the cell value when left out. */
        cell?: Snippet<[TableCellState]> | undefined;
        /** Renders a column header's content; the header text when left out. */
        header?: Snippet<[TableColumn]> | undefined;
      },
      HTMLTableElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Table` on the headless path: the primitive owns
  // the sort/selection machine and the grid keyboard contract; Svelte owns the
  // rows. Focus follows the machine: a prevented default on a grid key is the
  // primitive saying the cursor moved, and the probe puts the ring on the row
  // it names.
  import { tablePrimitive, tableCellValue } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import { usePrimitive, partProps, bindPartAction, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  const EMPTY_COLUMNS: readonly TableColumn[] = [];
  const EMPTY_ROWS: readonly TableRow[] = [];

  let {
    selected = $bindable(),
    sortedBy = $bindable(),
    sortDirection = $bindable(),
    cell,
    header,
    ...rest
  }: TableProps = $props();

  const split = $derived(splitOptions(tablePrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(tablePrimitive, () => {
    const reportSelection = split.options.onChange ?? split.options.onSelectionChange;
    const reportSort = split.options.onSortChange;
    return {
      ...split.options,
      selected,
      sortedBy,
      sortDirection,
      onChange: (ids) => {
        selected = ids;
        reportSelection?.(ids);
      },
      onSelectionChange: undefined,
      onSortChange: (sort) => {
        sortedBy = sort?.id ?? "";
        sortDirection = sort?.direction;
        reportSort?.(sort);
      },
    };
  }, _uid);

  const root = $derived(handle.part("root"));
  const captionPart = $derived(handle.part("caption"));
  const head = $derived(handle.part("head"));
  const body = $derived(handle.part("body"));
  const selectAll = $derived(handle.part("select-all"));
  const selectionHeader = $derived(handle.part("selection-header"));
  const emptyRow = $derived(handle.part("empty-row"));
  const emptyCell = $derived(handle.part("empty-cell"));

  const columnList = $derived(split.options.columns ?? EMPTY_COLUMNS);
  const rowList = $derived(split.options.rows ?? EMPTY_ROWS);
  const captionText = $derived(String((captionPart?.state as { caption?: unknown } | undefined)?.caption ?? ""));
  const emptyText = $derived(String((emptyCell?.state as { label?: unknown } | undefined)?.label ?? ""));
</script>

{#snippet cellValue(value: TableCell | undefined)}
  {#if typeof value === "string"}{value}{:else if Array.isArray(value)}{#each value as child}<Describe node={child as Child} />{/each}{/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    {#if captionPart}<svelte:element this={captionPart.tag} {...partProps(captionPart)}>{captionText}</svelte:element>{/if}
    {#if head}
      <svelte:element this={head.tag} {...partProps(head)}>
        <tr>
          {#if selectionHeader}
            <svelte:element this={selectionHeader.tag} {...partProps(selectionHeader)}>
              {#if selectAll}<svelte:element this={selectAll.tag} {...partProps(selectAll)}></svelte:element>{/if}
            </svelte:element>
          {/if}
          {#each columnList as column, index (column.id)}
            {@const columnPart = handle.part("column", { index })}
            {@const sortButton = handle.part("sort-button", { index })}
            {#if columnPart}
              <svelte:element this={columnPart.tag} {...partProps(columnPart)}>{#if column.sortable === true && sortButton}<svelte:element this={sortButton.tag} {...partProps(sortButton)}>{#if header}{@render header(column)}{:else}{@render cellValue(column.header)}{/if}</svelte:element>{:else if header}{@render header(column)}{:else}{@render cellValue(column.header)}{/if}</svelte:element>
            {/if}
          {/each}
        </tr>
      </svelte:element>
    {/if}
    {#if body}
      <svelte:element this={body.tag} {...partProps(body)}>
        {#if rowList.length === 0}
          {#if emptyRow}
            <svelte:element this={emptyRow.tag} {...partProps(emptyRow)}>
              {#if emptyCell}<svelte:element this={emptyCell.tag} {...partProps(emptyCell)}>{emptyText}</svelte:element>{/if}
            </svelte:element>
          {/if}
        {:else}
          {#each rowList as row, index (row.id)}
            {@const address = { index }}
            {@const rowPart = handle.part("row", address)}
            {@const checkbox = handle.part("row-selection", address)}
            {@const selectionCell = handle.part("selection-cell", address)}
            {#if rowPart}
              <svelte:element this={rowPart.tag} {...partProps(rowPart)}>
                {#if selectionCell}
                  <svelte:element this={selectionCell.tag} {...partProps(selectionCell)}>
                    {#if checkbox}<svelte:element this={checkbox.tag} {...partProps(checkbox)}></svelte:element>{/if}
                  </svelte:element>
                {/if}
                {#each columnList as column, columnIndex (column.id)}
                  {@const cellPart = handle.part("cell", { index, scope: column.id })}
                  {@const value = tableCellValue(row, column, columnIndex)}
                  {#if cellPart}
                    <svelte:element this={cellPart.tag} {...partProps(cellPart)}>{#if cell}{@render cell({ row, column, value, rowIndex: index, columnIndex })}{:else}{@render cellValue(value)}{/if}</svelte:element>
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
