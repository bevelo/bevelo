<script lang="ts">
  // The Svelte adapter for `Tree` on the headless path: the primitive owns the
  // expansion machine, the visible window and the keyboard contract; Svelte
  // owns the rows. Focus follows the machine: a prevented default on keydown
  // is the primitive saying the cursor moved, and the DOM probe puts the ring
  // on the row it names.
  import { treePrimitive } from "@ui-kit/core";
  import { usePrimitive, partProps } from "./headless.svelte";

  const EMPTY_ITEMS: readonly never[] = [];
  const EMPTY_IDS: readonly string[] = [];
  const INDICATOR = "▸";

  let {
    items = EMPTY_ITEMS, expanded = undefined, defaultExpanded = EMPTY_IDS,
    selected = undefined, disabled = undefined, label = undefined, indent = undefined,
    onchange = undefined, onexpandedchange = undefined, onselect = undefined,
    onChange = undefined, onExpandedChange = undefined, onSelect = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const handle = usePrimitive(treePrimitive, () => ({
    items, expanded, defaultExpanded, selected, disabled, label, indent,
    onChange: onChange ?? onchange,
    onExpandedChange: onExpandedChange ?? onexpandedchange,
    onSelect: onSelect ?? onselect,
  } as never));

  const api = handle.api as { visibleIds(): readonly string[] };

  let rootNode = $state<HTMLElement | null>(null);

  function focusMovingRow(event: KeyboardEvent): void {
    if (!event.defaultPrevented) return;
    const id = (handle.instance.get() as { focused?: string }).focused;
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
  const rowIds = $derived.by(() => {
    handle.revision;
    return api.visibleIds();
  });
  const hostProps = $derived({ ...rest, onkeydown: focusMovingRow });
</script>

{#if root}
  <svelte:element this={root.tag} bind:this={rootNode} {...partProps(root, hostProps)}>
    {#each rowIds as id, index (id)}
      {@const address = { index }}
      {@const rowPart = handle.part("row", address)}
      {@const indicator = handle.part("indicator", address)}
      {@const labelPart = handle.part("label", address)}
      {@const labelState = (labelPart as { state?: { label?: string } } | undefined)?.state}
      {#if rowPart}
        <svelte:element this={rowPart.tag} {...partProps(rowPart, { onclick: (event: Event) => { if ((handle.instance.get() as { focused?: string }).focused !== id) return; (event.currentTarget as HTMLElement).focus(); } })}>{#if indicator}<svelte:element this={indicator.tag} {...partProps(indicator)}>{INDICATOR}</svelte:element>{/if}{#if labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{labelState?.label ?? ""}</svelte:element>{/if}</svelte:element>
      {/if}
    {/each}
  </svelte:element>
{/if}
