<script module lang="ts">
  // @stable — follows semver.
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

  /** The imperative half of an `Accordion`, returned by the instance's `api()`. Each call is a press, so it reports through `onChange`. */
  export interface AccordionApi {
    open(value: string): void;
    close(value: string): void;
    openAll(): void;
    closeAll(): void;
  }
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
    const report = split.options.onChange;
    return {
      ...split.options,
      value,
      onChange: (next: string[]) => {
        value = next;
        report?.(next);
      },
    };
  }, _uid);

  /** Opens or closes the named items as presses on their triggers would. */
  export function api(): AccordionApi {
    const open = (target: string): void => {
      if (!handle.api.isOpen(target)) handle.api.toggle(target);
    };
    const close = (target: string): void => {
      if (handle.api.isOpen(target)) handle.api.toggle(target);
    };
    return {
      open,
      close,
      openAll: () => {
        for (const entry of split.options.items ?? []) open(entry.value);
      },
      closeAll: () => {
        for (const entry of split.options.items ?? []) close(entry.value);
      },
    };
  }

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
