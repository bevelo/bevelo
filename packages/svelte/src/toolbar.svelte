<script lang="ts">
  // The Svelte adapter for `Toolbar` on the headless path: the primitive owns
  // the roving tab stop and the arrow-key machine; the registry (core's roving
  // focus binding) turns the tab stop into real focus; Svelte owns the row.
  import { toolbarPrimitive } from "@ui-kit/core";
  import { usePrimitive, partProps } from "./headless.svelte";
  import { createRoving } from "./roving.svelte";
  import ToolbarItemNode from "./toolbar-item.svelte";

  let {
    orientation = undefined, disabled = undefined, label = undefined, items = [],
    onclick = undefined, onaction = undefined,
    onClick = undefined, onAction = undefined, ...rest
  }: Record<string, unknown> = $props();

  const handle = usePrimitive(toolbarPrimitive, () => ({
    orientation, disabled, label, items,
    onClick: onClick ?? onclick,
    onAction: onAction ?? onaction,
  } as never));

  const roving = createRoving();
  const state = $derived(handle.state as { focusRequest?: number; activeValue?: string });

  $effect(() => {
    roving.sync(state.focusRequest ?? 0, state.activeValue ?? "");
  });

  function partOf(name: string, scope: string): ReturnType<typeof handle.part> {
    return handle.part(name, { scope });
  }

  const root = $derived(handle.part("root"));
  const rows = $derived(items as readonly never[]);
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>{#each rows as item (item.value)}<ToolbarItemNode {item} {partOf} {roving} />{/each}</svelte:element>
{/if}
