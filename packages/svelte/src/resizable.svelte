<script lang="ts">
  // The Svelte adapter for `Resizable` on the headless path: the primitive owns
  // the layout machine; the dom probes measure and settle drags; Svelte owns
  // the panels. Panel content is the host's snippet, dealt by index.
  import { resizablePrimitive } from "@ui-kit/core";
  import type { Snippet } from "svelte";
  import { resizableGroupExtent, resizablePrepareDrag, resizableReleaseDrag } from "@ui-kit/dom";
  import { usePrimitive, partProps } from "./headless.svelte";

  const EMPTY_PANELS: readonly never[] = [];

  let {
    direction = undefined, panels = EMPTY_PANELS, disabled = undefined,
    label = undefined, id = undefined, children = undefined,
    onresize = undefined, onResize = undefined, ...rest
  }: Record<string, unknown> & { children?: Snippet | readonly Snippet[] } = $props();

  const handle = usePrimitive(resizablePrimitive, () => ({
    direction, panels, disabled, label,
    onResize: onResize ?? onresize,
    measureGroup: resizableGroupExtent,
    prepareDrag: resizablePrepareDrag,
    releaseDrag: resizableReleaseDrag,
  } as never));

  const root = $derived(handle.part("root"));
  const panelList = $derived(panels as readonly { id: string }[]);
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, { ...rest, ...(id !== undefined ? { id } : {}) })}>
    {#each panelList as panel, index (panel.id)}
      {#if index > 0}
        {@const separator = handle.part("handle", { index: index - 1 })}
        {#if separator}<svelte:element this={separator.tag} {...partProps(separator)}></svelte:element>{/if}
      {/if}
      {@const panelPart = handle.part("panel", { index })}
      {#if panelPart}
        <svelte:element this={panelPart.tag} {...partProps(panelPart)}></svelte:element>
      {/if}
    {/each}
  </svelte:element>
{/if}
