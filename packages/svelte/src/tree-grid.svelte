<script lang="ts">
  // The Svelte adapter for `TreeGrid` on the headless path: the primitive owns
  // the expansion machine, the visible window and the keyboard contract;
  // Svelte owns the rows. Focus follows the machine: a prevented default on
  // keydown is the primitive saying the cursor moved, and the DOM probe puts
  // the ring on the row it names.
  import { treeGridPrimitive, treeGridColumns, treeGridCellValue } from "@ui-kit/core";
  import type { Child } from "@ui-kit/core";
  import { treeGridPressBelongsToRow } from "@ui-kit/dom";
  import { usePrimitive, partProps } from "./headless.svelte";
  import Describe from "./describe.svelte";

  const EMPTY_COLUMNS: readonly never[] = [];
  const EMPTY_ITEMS: readonly never[] = [];

  interface TreeGridItem {
    id: string;
    label: string;
    children?: readonly TreeGridItem[];
    [key: string]: unknown;
  }

  let {
    columns = EMPTY_COLUMNS, items = EMPTY_ITEMS,
    expanded = undefined, defaultExpanded = undefined, selection = undefined, selected = undefined,
    disabled = undefined, label = undefined, caption = undefined,
    stickyHeader = undefined, emptyLabel = undefined, indent = undefined,
    onexpandedchange = undefined, onchange = undefined, onselectionchange = undefined,
    onExpandedChange = undefined, onChange = undefined, onSelectionChange = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const handle = usePrimitive(treeGridPrimitive, () => ({
    columns, items, expanded, defaultExpanded, selection, selected, disabled, label, caption,
    stickyHeader, emptyLabel, indent,
    pressBelongsToRow: treeGridPressBelongsToRow,
    onExpandedChange: onExpandedChange ?? onexpandedchange,
    onChange: onChange ?? onchange,
    onSelectionChange: onSelectionChange ?? onselectionchange,
  } as never));

  const api = handle.api as { visibleIds(): readonly string[] };

  function focusedId(): string | undefined {
    return (handle.instance.get() as { focused?: string }).focused;
  }

  let rootNode = $state<HTMLElement | null>(null);

  function focusMovingRow(event: KeyboardEvent): void {
    if (!event.defaultPrevented) return;
    const id = focusedId();
    if (id === undefined) return;
    if (rootNode === null) return;
    for (const candidate of rootNode.querySelectorAll<HTMLElement>("[data-id]")) {
      if (candidate.getAttribute("data-id") === id) {
        candidate.focus();
        return;
      }
    }
  }

  const root = $derived(handle.part("root"));
  const captionPart = $derived(handle.part("caption"));
  const head = $derived(handle.part("head"));
  const body = $derived(handle.part("body"));
  const emptyRow = $derived(handle.part("empty-row"));
  const emptyCell = $derived(handle.part("empty-cell"));
  const emptyStatus = $derived(handle.part("empty-status"));

  const columnList = $derived(columns as readonly { id: string; header: unknown }[]);
  const itemList = $derived(items as readonly TreeGridItem[]);
  const effectiveColumns = $derived(treeGridColumns({ columns: columnList as never, items: itemList as never }) as readonly { id: string; header: unknown }[]);
  const dataColumns = $derived(effectiveColumns.slice(1));

  const rowIds = $derived.by(() => {
    handle.revision;
    return api.visibleIds();
  });
</script>

{#if root}
  <svelte:element this={root.tag} bind:this={rootNode} {...partProps(root, { ...rest, onkeydown: focusMovingRow })}>
    {#if captionPart}<svelte:element this={captionPart.tag} {...partProps(captionPart)}>{caption as string ?? ""}</svelte:element>{/if}
    {#if head}
      <svelte:element this={head.tag} {...partProps(head)}>
        <tr role="row">
          {#each effectiveColumns as column, index (column.id)}
            {@const columnPart = handle.part("column", { index })}
            {#if columnPart}<svelte:element this={columnPart.tag} {...partProps(columnPart)}>{#if typeof column.header === "string"}{column.header}{:else if Array.isArray(column.header)}{#each column.header as child}<Describe node={child as Child} />{/each}{/if}</svelte:element>{/if}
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
                  {#if emptyStatus}<svelte:element this={emptyStatus.tag} {...partProps(emptyStatus)}>{emptyLabel as string ?? ""}</svelte:element>{/if}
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
            {@const indentState = (handle.part("indent", address)?.state ?? {}) as { label?: string }}
            {@const rowState = (handle.part("row", address)?.state ?? {}) as { item?: TreeGridItem }}
            {#if row}
              <svelte:element this={row.tag} {...partProps(row, { onclick: (event: MouseEvent & { currentTarget: HTMLElement }) => { if (!treeGridPressBelongsToRow(event)) return; if (focusedId() !== id) return; event.currentTarget.focus(); } })}>
                {#if treeCell}
                  <svelte:element this={treeCell.tag} {...partProps(treeCell)}>
                    {#if indentPart}
                      <svelte:element this={indentPart.tag} {...partProps(indentPart)}>
                        {#if toggle}<svelte:element this={toggle.tag} {...partProps(toggle)}></svelte:element>{/if}
                        {#if placeholder}<svelte:element this={placeholder.tag} {...partProps(placeholder)}></svelte:element>{/if}
                        {indentState.label ?? ""}
                      </svelte:element>
                    {/if}
                  </svelte:element>
                {/if}
                {#each dataColumns as column (column.id)}
                  {@const cellPart = handle.part("cell", { index, scope: column.id })}
                  {@const cellValue = treeGridCellValue(column as never, rowState.item as never)}
                  {#if cellPart}
                    <svelte:element this={cellPart.tag} {...partProps(cellPart)}>{#if typeof cellValue === "string"}{cellValue}{:else if Array.isArray(cellValue)}{#each cellValue as child}<Describe node={child as Child} />{/each}{/if}</svelte:element>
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
