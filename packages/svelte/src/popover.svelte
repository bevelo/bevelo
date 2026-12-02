<script lang="ts">
  // The Svelte adapter for `Popover` on the headless path: the primitive owns
  // the open graph; the anchored-panel binding owns positioning, presence and
  // dismissal; Svelte owns the elements and the portal. A press on the trigger
  // is left alone: it decides whether the panel closes.
  import { popoverPrimitive } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import type { Snippet } from "svelte";
  import { bindPartAction, usePrimitive, partProps, portal } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let {
    open = undefined, defaultOpen = undefined, disabled = undefined, modal = undefined,
    placement = undefined, offset = undefined, side = undefined, align = undefined,
    sideOffset = undefined, alignOffset = undefined, collisionPadding = undefined,
    collisionBoundary = undefined, label = "", anchor: anchorFn = undefined,
    arrow = undefined, arrowPadding = undefined, children = undefined,
    onopenchange = undefined, onOpenChange = undefined, style: hostStyle = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(popoverPrimitive, () => ({
    open, defaultOpen, disabled, modal,
    placement, side, align, offset, sideOffset, alignOffset,
    collisionPadding, collisionBoundary, arrow, arrowPadding,
    label,
    anchor: anchorFn,
    onOpenChange: onOpenChange ?? onopenchange,
  } as never), _uid);

  // The children prop is the description channel when it is a Child list, a
  // snippet when it is a function.
  const description = $derived(
    Array.isArray(children) ? (children as readonly Child[]) : undefined,
  );
  const snippet = $derived(typeof children === "function" ? (children as Snippet) : undefined);

  const root = $derived(handle.part("root"));
  const state = $derived(handle.state as { showing?: boolean });
  const mergedStyle = $derived(
    `position:fixed;left:0;top:0;margin:0;${typeof hostStyle === "string" ? hostStyle : ""}`,
  );
</script>

{#if root}
  <svelte:element this={root.tag} use:portal use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, { ...rest, style: mergedStyle })}><div data-slot="content">{#if snippet}{@render snippet()}{/if}</div>{#if state.showing === true && description}{#each description as child}<Describe node={child} />{/each}{/if}<div data-slot="panel-content"></div></svelte:element>
{/if}
