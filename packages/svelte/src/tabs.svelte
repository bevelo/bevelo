<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PrimitiveTabsApi, PrimitiveTabsItem, PrimitiveTabsOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** One tab, as the `item` and `panel` snippets receive it. */
  export interface TabsItemState {
    readonly item: PrimitiveTabsItem;
    readonly index: number;
    readonly selected: boolean;
    readonly disabled: boolean;
  }

  /** Props for `Tabs`. `value` is bindable. */
  export interface TabsProps
    extends PrimitiveProps<
      PrimitiveTabsOptions,
      {
        /** Renders a tab's content after its icon; the label text when left out. */
        item?: Snippet<[TabsItemState]> | undefined;
        /** Renders a panel's content; the item's `content` when left out. */
        panel?: Snippet<[TabsItemState]> | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Tabs` on the headless path: Core owns selection,
  // roving focus movement, and indicator box measurement; Svelte owns the
  // elements.
  import { tabsPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  const NO_ITEMS: readonly PrimitiveTabsItem[] = [];

  let { value = $bindable(), item: itemSnippet, panel: panelSnippet, ...rest }: TabsProps = $props();

  const split = $derived(splitOptions(tabsPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(tabsPrimitive, () => {
    const report = split.options.onChange;
    return {
      ...split.options,
      value,
      defaultValue: split.options.defaultValue ?? "",
      orientation: split.options.orientation ?? "horizontal",
      activationMode: split.options.activationMode ?? "automatic",
      mountAllPanels: split.options.mountAllPanels !== false,
      disabled: split.options.disabled === true,
      items: split.options.items ?? NO_ITEMS,
      label: split.options.label ?? "",
      indicator: split.options.indicator === true,
      onChange: (next: string) => {
        value = next;
        report?.(next);
      },
    };
  }, _uid);

  /** The primitive's api: `select`, `selectedValue`, `setFocus`, `focusValue` and the id lookups. */
  export function api(): PrimitiveTabsApi {
    return handle.api;
  }

  const root = $derived(handle.part("root"));
  const list = $derived(handle.part("list"));
  const indicatorPart = $derived(handle.part("indicator"));
  const itemList = $derived(split.options.items ?? NO_ITEMS);

  function itemState(item: PrimitiveTabsItem, index: number): TabsItemState {
    const state = handle.part("tab", { index })?.state as { selected?: boolean; disabled?: boolean } | undefined;
    return { item, index, selected: state?.selected === true, disabled: state?.disabled === true };
  }
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle, name: "root" }} {...partProps(root, split.attrs)}>
    {#if list}
      <svelte:element this={list.tag} use:bindPartAction={{ handle, name: "list" }} {...partProps(list)}>
        {#each itemList as item, index (item.value)}
          {@const tab = handle.part("tab", { index })}
          {@const icon = handle.part("icon", { index })}
          {#if tab}
            <svelte:element this={tab.tag} use:bindPartAction={{ handle, name: "tab", address: { index } }} {...partProps(tab)}>{#if icon && item.icon !== undefined}<svelte:element this={icon.tag} {...partProps(icon)}>{#each item.icon as child}<Describe node={child} />{/each}</svelte:element>{/if}{#if itemSnippet}{@render itemSnippet(itemState(item, index))}{:else}{item.label}{/if}</svelte:element>
          {/if}
        {/each}
        {#if indicatorPart}<svelte:element this={indicatorPart.tag} use:bindPartAction={{ handle, name: "indicator" }} {...partProps(indicatorPart)}></svelte:element>{/if}
      </svelte:element>
    {/if}
    {#each itemList as item, index ("panel:" + item.value)}
      {@const panel = handle.part("panel", { index })}
      {#if panel}
        <svelte:element this={panel.tag} use:bindPartAction={{ handle, name: "panel", address: { index } }} {...partProps(panel)}>{#if panelSnippet}{@render panelSnippet(itemState(item, index))}{:else if item.content !== undefined}{#each item.content as child}<Describe node={child} />{/each}{/if}</svelte:element>
      {/if}
    {/each}
  </svelte:element>
{/if}
