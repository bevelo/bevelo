<script module lang="ts">
  import type { Snippet } from "svelte";
  import type { PrimitiveTreeOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One visible row, as the `item` snippet receives it. */
  export interface TreeRowState {
    readonly id: string;
    readonly label: string;
    readonly level: number;
    readonly hasChildren: boolean;
    readonly expanded: boolean;
    readonly disabled: boolean;
    readonly selected: boolean;
    readonly tabStop: boolean;
  }

  /** Props for `Tree`. `expanded` is bindable. */
  export interface TreeProps
    extends PrimitiveProps<
      PrimitiveTreeOptions,
      {
        /** Renders a row's content inside its label part; the label text when left out. */
        item?: Snippet<[TreeRowState]> | undefined;
        /** The branch indicator's content. */
        indicator?: string | Snippet<[{ readonly expanded: boolean }]> | undefined;
      },
      HTMLUListElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Tree` on the headless path: the primitive owns the
  // expansion machine, the visible window and the keyboard contract; Svelte
  // owns the rows. Focus follows the machine: a prevented default on keydown
  // is the primitive saying the cursor moved, and the DOM probe puts the ring
  // on the row it names.
  import { treePrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, bindPartAction, splitOptions } from "./headless.svelte.js";

  let { expanded = $bindable(), item, indicator = "▸", ...rest }: TreeProps = $props();

  const split = $derived(splitOptions(treePrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(treePrimitive, () => {
    const report = split.options.onChange ?? split.options.onExpandedChange;
    return {
      ...split.options,
      expanded,
      onChange: (ids: string[]) => {
        expanded = ids;
        report?.(ids);
      },
      onExpandedChange: undefined,
    };
  }, _uid);

  const root = $derived(handle.part("root"));
  const rowIds = $derived.by(() => {
    handle.revision;
    return handle.api.visibleIds();
  });
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    {#each rowIds as id, index (id)}
      {@const address = { index }}
      {@const rowPart = handle.part("row", address)}
      {@const indicatorPart = handle.part("indicator", address)}
      {@const labelPart = handle.part("label", address)}
      {#if rowPart}
        {@const row = rowPart.state as unknown as TreeRowState}
        <svelte:element this={rowPart.tag} {...partProps(rowPart)}>{#if indicatorPart}<svelte:element this={indicatorPart.tag} {...partProps(indicatorPart)}>{#if typeof indicator === "function"}{@render indicator({ expanded: row.expanded })}{:else}{indicator}{/if}</svelte:element>{/if}{#if labelPart}<svelte:element this={labelPart.tag} {...partProps(labelPart)}>{#if item}{@render item(row)}{:else}{row.label}{/if}</svelte:element>{/if}</svelte:element>
      {/if}
    {/each}
  </svelte:element>
{/if}
