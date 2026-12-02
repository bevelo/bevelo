<script lang="ts">
  // The Svelte adapter for `Tooltip` on the headless path: the primitive owns
  // the delay machine; the anchored-panel binding owns positioning, presence
  // and dismissal; Svelte owns the elements and the portal.
  import { tooltipPrimitive } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import { hoverCapability } from "@bevelo/dom";
  import type { Snippet } from "svelte";
  import { bindPartAction, usePrimitive, partProps, portal } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let {
    label = "", open = undefined, defaultOpen = undefined,
    delayDuration = undefined, closeDelay = undefined, id = undefined,
    placement = undefined, offset = undefined, side = undefined, align = undefined,
    sideOffset = undefined, alignOffset = undefined, collisionPadding = undefined,
    collisionBoundary = undefined, anchor: anchorFn = undefined,
    arrow = undefined, arrowPadding = undefined, children = undefined,
    onopenchange = undefined, onOpenChange = undefined, style: hostStyle = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(tooltipPrimitive, () => ({
    label, open, defaultOpen, delayDuration, closeDelay, id,
    placement, side, align, offset, sideOffset, alignOffset,
    collisionPadding, collisionBoundary, arrow, arrowPadding,
    anchor: anchorFn,
    onOpenChange: onOpenChange ?? onopenchange,
    canHover: hoverCapability,
  } as never), _uid);

  const description = $derived(
    Array.isArray(children) ? (children as readonly Child[]) : undefined,
  );
  const snippet = $derived(typeof children === "function" ? (children as Snippet) : undefined);

  const root = $derived(handle.part("root"));
  const content = $derived(handle.part("content"));
  const mergedStyle = $derived(
    `position:fixed;left:0;top:0;margin:0;${typeof hostStyle === "string" ? hostStyle : ""}`,
  );
</script>

{#if root}
  <svelte:element this={root.tag} use:portal use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, { ...rest, style: mergedStyle, id: id as string | undefined })}>{#if content}<svelte:element this={content.tag} {...partProps(content)}>{#if snippet}{@render snippet()}{/if}</svelte:element>{/if}{#if description}{#each description as child}<Describe node={child} />{/each}{:else if label !== ""}{label}{/if}</svelte:element>
{/if}
