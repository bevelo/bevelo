<script lang="ts">
  // The Svelte adapter for `Table` on the headless path: the primitive owns
  // the sort/selection machine and the grid keyboard contract; Svelte owns the
  // rows. Focus follows the machine: a prevented default on a grid key is the
  // primitive saying the cursor moved, and the probe puts the ring on the row
  // it names.
  import { tablePrimitive, tableCellValue } from "@ui-kit/core";
  import type { Child } from "@ui-kit/core";
  import { tablePressBelongsToRow } from "@ui-kit/dom";
  import { usePrimitive, partProps } from "./headless.svelte";
  import Describe from "./describe.svelte";

  const EMPTY_COLUMNS: readonly never[] = [];
  const EMPTY_ROWS: readonly never[] = [];

  const FOCUS_KEYS: ReadonlySet<string> = new Set([
    "ArrowUp",
    "ArrowDown",
    "Home",
    "End",
    "PageUp",
    "PageDown",
  ]);

  interface TableRowShape {
    id: string;
    [key: string]: unknown;
  }

  let {
    columns = EMPTY_COLUMNS, rows = EMPTY_ROWS,
    sort = undefined, defaultSort = undefined, selection = undefined,
    defaultSelection = undefined, disabled = undefined, label = undefined,
    caption = undefined, emptyLabel = undefined, stickyHeader = undefined,
    onsortchange = undefined, onchange = undefined, onselectionchange = undefined, onactivate = undefined,
    onSortChange = undefined, onChange = undefined, onSelectionChange = undefined, onActivate = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const handle = usePrimitive(tablePrimitive, () => ({
    columns, rows, sort, defaultSort, selection, defaultSelection, disabled,
    label, caption, emptyLabel, stickyHeader,
    pressBelongsToRow: tablePressBelongsToRow,
    onSortChange: onSortChange ?? onsortchange,
    onChange: onChange ?? onchange,
    onSelectionChange: onSelectionChange ?? onselectionchange,
    onActivate: onActivate ?? onactivate,
  } as never));

  let rootNode = $state<HTMLElement | null>(null);

  const focusMovingRow = (event: KeyboardEvent): void => {
    if (!FOCUS_KEYS.has(event.key)) return;
    if (!event.defaultPrevented) return;
    const id = (handle.instance.get() as { focused?: string }).focused;
    if (id === undefined) return;
    if (rootNode === null) return;
    for (const candidate of rootNode.querySelectorAll<HTMLElement>("[data-row]")) {
      if (candidate.getAttribute("data-row") === id) {
        candidate.focus();
        return;
      }
    }
  };

  const root = $derived(handle.part("root"));
  const captionPart = $derived(handle.part("caption"));
  const head = $derived(handle.part("head"));
  const body = $derived(handle.part("body"));
  const selectAll = $derived(handle.part("select-all"));
  const selectionHeader = $derived(handle.part("selection-header"));
  const emptyRow = $derived(handle.part("empty-row"));
  const emptyCell = $derived(handle.part("empty-cell"));

  const columnList = $derived(columns as readonly { id: string; header: unknown; sortable?: boolean }[]);
  const rowList = $derived(rows as readonly TableRowShape[]);
</script>

{#snippet cellValue(value: unknown)}
  {#if typeof value === "string"}{value}{:else if Array.isArray(value)}{#each value as child}<Describe node={child as Child} />{/each}{/if}
{/snippet}

{#if root}
  <svelte:element this={root.tag} bind:this={rootNode} {...partProps(root, { ...rest, onkeydown: focusMovingRow })}>
    {#if captionPart}<svelte:element this={captionPart.tag} {...partProps(captionPart)}>{caption as string ?? ""}</svelte:element>{/if}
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
              <svelte:element this={columnPart.tag} {...partProps(columnPart)}>{#if column.sortable === true && sortButton}<svelte:element this={sortButton.tag} {...partProps(sortButton)}>{@render cellValue(column.header)}</svelte:element>{:else}{@render cellValue(column.header)}{/if}</svelte:element>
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
              {#if emptyCell}<svelte:element this={emptyCell.tag} {...partProps(emptyCell)}>{emptyLabel as string ?? ""}</svelte:element>{/if}
            </svelte:element>
          {/if}
        {:else}
          {#each rowList as row, index (row.id)}
            {@const address = { index }}
            {@const rowPart = handle.part("row", address)}
            {@const checkbox = handle.part("row-selection", address)}
            {@const selectionCell = handle.part("selection-cell", address)}
            {#if rowPart}
              <svelte:element this={rowPart.tag} {...partProps(rowPart, { onclick: (event: MouseEvent & { currentTarget: HTMLElement }) => { if (!tablePressBelongsToRow(event)) return; event.currentTarget.focus(); } })}>
                {#if selectionCell}
                  <svelte:element this={selectionCell.tag} {...partProps(selectionCell)}>
                    {#if checkbox}<svelte:element this={checkbox.tag} {...partProps(checkbox)}></svelte:element>{/if}
                  </svelte:element>
                {/if}
                {#each columnList as column, columnIndex (column.id)}
                  {@const cell = handle.part("cell", { index, scope: column.id })}
                  {@const value = tableCellValue(row as never, column as never, columnIndex)}
                  {#if cell}
                    <svelte:element this={cell.tag} {...partProps(cell)}>{@render cellValue(value)}</svelte:element>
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
