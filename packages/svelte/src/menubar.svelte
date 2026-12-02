<script lang="ts">
  // The Svelte adapter for `Menubar` on the headless path: the primitive owns
  // the open machine and the roving tab stop; Svelte owns the item buttons and
  // focus orchestration.
  import { menubarPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte.js";

  let {
    items = [], label = undefined, expanded = undefined,
    onmenuopen = undefined, onmenuclose = undefined,
    onMenuOpen = undefined, onMenuClose = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(menubarPrimitive, () => ({
    items, label, expanded,
    onMenuOpen: onMenuOpen ?? onmenuopen,
    onMenuClose: onMenuClose ?? onmenuclose,
  } as never), _uid);

  const state = $derived(handle.state as { focusRequest: number; activeValue: string });

  const root = $derived(handle.part("root"));
  const itemList = $derived(items as readonly { value: string; label: string; disabled?: boolean }[]);
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>
    {#each itemList as item, index (item.value)}
      {@const trigger = handle.part("menu-trigger", { index })}
      {#if trigger}
        <svelte:element this={trigger.tag} {...partProps(trigger)}>{item.label}</svelte:element>
      {/if}
    {/each}
  </svelte:element>
{/if}
