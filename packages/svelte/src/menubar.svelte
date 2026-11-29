<script lang="ts">
  // The Svelte adapter for `Menubar` on the headless path: the primitive owns
  // the open machine and the roving tab stop; Svelte owns the item buttons and
  // focus orchestration.
  import { menubarPrimitive } from "@ui-kit/core";
  import { usePrimitive, partProps } from "./headless.svelte";
  import { createRoving } from "./roving.svelte";

  let {
    items = [], label = undefined, expanded = undefined,
    onmenuopen = undefined, onmenuclose = undefined,
    onMenuOpen = undefined, onMenuClose = undefined, ...rest
  }: Record<string, unknown> = $props();

  const handle = usePrimitive(menubarPrimitive, () => ({
    items, label, expanded,
    onMenuOpen: onMenuOpen ?? onmenuopen,
    onMenuClose: onMenuClose ?? onmenuclose,
  } as never));

  const state = $derived(handle.state as { focusRequest: number; activeValue: string });
  const roving = createRoving();

  $effect(() => {
    handle.revision;
    roving.sync(state.focusRequest, state.activeValue);
  });

  const root = $derived(handle.part("root"));
  const itemList = $derived(items as readonly { value: string; label: string; disabled?: boolean }[]);
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>
    {#each itemList as item, index (item.value)}
      {@const trigger = handle.part("menu-trigger", { index })}
      {#if trigger}
        <svelte:element this={trigger.tag} use:roving.use={item.value} {...partProps(trigger)}>{item.label}</svelte:element>
      {/if}
    {/each}
  </svelte:element>
{/if}
