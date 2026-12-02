<script lang="ts">
  // The Svelte adapter for `Toolbar` on the headless path: the primitive owns
  // the roving tab stop and the arrow-key machine; the registry (core's roving
  // focus binding) turns the tab stop into real focus; Svelte owns the row.
  import { toolbarPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte.js";
  import ToolbarItemNode from "./toolbar-item.svelte";

  let {
    orientation = undefined, disabled = undefined, label = undefined, items = [],
    onclick = undefined, onaction = undefined,
    onClick = undefined, onAction = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(toolbarPrimitive, () => ({
    orientation, disabled, label, items,
    onClick: onClick ?? onclick,
    onAction: onAction ?? onaction,
  } as never), _uid);

  const state = $derived(handle.state as { focusRequest?: number; activeValue?: string });


  function partOf(name: string, scope: string): ReturnType<typeof handle.part> {
    return handle.part(name, { scope });
  }

  const root = $derived(handle.part("root"));
  const rows = $derived(items as readonly never[]);
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>{#each rows as item (item.value)}<ToolbarItemNode {item} {partOf} />{/each}</svelte:element>
{/if}
