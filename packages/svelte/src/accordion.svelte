<script module lang="ts">
  import type { Snippet } from "svelte";
  import type { PrimitiveAccordionItem, PrimitiveAccordionOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One disclosure, as the `item` and `panel` snippets receive it. */
  export interface AccordionItemState {
    readonly item: PrimitiveAccordionItem;
    readonly open: boolean;
    readonly disabled: boolean;
  }

  /** Props for `Accordion`. `value` (the open set) is bindable. */
  export interface AccordionProps
    extends PrimitiveProps<
      PrimitiveAccordionOptions,
      {
        /** Renders a trigger's content; the item's label when left out. */
        item?: Snippet<[AccordionItemState]> | undefined;
        /** Renders an open panel's content; the item's `content` list when left out. */
        panel?: Snippet<[AccordionItemState]> | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Accordion` on the headless path: the primitive owns
  // the open state, the roving tab stop and the keyboard contract; Svelte owns
  // the rows. Focus follows the primitive's `focused` value: the chained
  // keydown runs after the primitive's own handler, so a prevented default is
  // the machine saying it moved, and only then does focus have somewhere to go.
  import { accordionPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let { value = $bindable(), item: itemContent, panel: panelContent, ...rest }: AccordionProps = $props();

  const split = $derived(splitOptions(accordionPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(accordionPrimitive, () => {
    const report = split.options.onChange ?? split.options.onValueChange;
    return {
      ...split.options,
      value,
      onChange: (next: string[]) => {
        value = next;
        report?.(next);
      },
      onValueChange: undefined,
    };
  }, _uid);

  const root = $derived(handle.part("root"));
  const rows = $derived(split.options.items ?? []);
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>
    {#each rows as item, index (item.value)}
      {@const address = { index }}
      {@const itemPart = handle.part("item", address)}
      {@const header = handle.part("header", address)}
      {@const trigger = handle.part("trigger", address)}
      {@const panel = handle.part("panel", address)}
      {#if itemPart}
        {@const row = itemPart.state as unknown as { open?: boolean; disabled?: boolean }}
        {@const rowState = { item, open: row.open === true, disabled: row.disabled === true }}
        <svelte:element this={itemPart.tag} {...partProps(itemPart)}>{#if header}<svelte:element this={header.tag} {...partProps(header)}>{#if trigger}<svelte:element this={trigger.tag} {...partProps(trigger)}>{#if itemContent}{@render itemContent(rowState)}{:else}{item.label}{/if}</svelte:element>{/if}</svelte:element>{/if}{#if panel}<svelte:element this={panel.tag} {...partProps(panel)}>{#if panelContent}{@render panelContent(rowState)}{:else if item.content}{#each item.content as child}<Describe node={child} />{/each}{/if}</svelte:element>{/if}</svelte:element>
      {/if}
    {/each}
  </svelte:element>
{/if}
