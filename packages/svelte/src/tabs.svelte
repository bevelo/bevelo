<script lang="ts">
  // The Svelte adapter for `Tabs` on the headless path: Core owns selection,
  // roving focus movement, and indicator box measurement; Svelte owns the
  // elements.
  import { tabsPrimitive } from "@bevelo/core";
  import type { PrimitiveTabsItem } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  const NO_ITEMS: readonly PrimitiveTabsItem[] = [];

  let {
    value = undefined, defaultValue = "", orientation = "horizontal",
    activationMode = "automatic", mountAllPanels = true, disabled = false,
    items = NO_ITEMS, id = undefined, label = "", indicator = false,
    onchange = undefined, onvaluechange = undefined,
    onChange = undefined, onValueChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(tabsPrimitive, () => ({
    value, defaultValue, orientation, activationMode,
    mountAllPanels: (mountAllPanels as boolean) !== false,
    disabled: disabled === true,
    items, id, label: label ?? "",
    indicator: indicator === true,
    onChange: onChange ?? onchange,
    onValueChange: onValueChange ?? onvaluechange,
  } as never), _uid);

  const root = $derived(handle.part("root"));
  const list = $derived(handle.part("list"));
  const indicatorPart = $derived(handle.part("indicator"));
  const itemList = $derived(items as readonly PrimitiveTabsItem[]);
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle: handle as never, name: "root" }} {...partProps(root, rest)}>
    {#if list}
      <svelte:element this={list.tag} use:bindPartAction={{ handle: handle as never, name: "list" }} {...partProps(list)}>
        {#each itemList as item, index (item.value)}
          {@const tab = handle.part("tab", { index })}
          {@const icon = handle.part("icon", { index })}
          {#if tab}
            <svelte:element this={tab.tag} use:bindPartAction={{ handle: handle as never, name: "tab", address: { index } }} {...partProps(tab)}>{#if icon && item.icon !== undefined}<svelte:element this={icon.tag} {...partProps(icon)}>{#each Array.isArray(item.icon) ? item.icon : [item.icon] as child}<Describe node={child} />{/each}</svelte:element>{/if}{item.label}</svelte:element>
          {/if}
        {/each}
        {#if indicatorPart}<svelte:element this={indicatorPart.tag} use:bindPartAction={{ handle: handle as never, name: "indicator" }} {...partProps(indicatorPart)}></svelte:element>{/if}
      </svelte:element>
    {/if}
    {#each itemList as item, index ("panel:" + item.value)}
      {@const panel = handle.part("panel", { index })}
      {#if panel}
        <svelte:element this={panel.tag} use:bindPartAction={{ handle: handle as never, name: "panel", address: { index } }} {...partProps(panel)}>{#if item.content !== undefined}{#each Array.isArray(item.content) ? item.content : [item.content] as child}<Describe node={child} />{/each}{/if}</svelte:element>
      {/if}
    {/each}
  </svelte:element>
{/if}
