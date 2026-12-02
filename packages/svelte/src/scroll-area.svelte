<script lang="ts">
  // The Svelte adapter for `ScrollArea` on the headless path: the primitive
  // and its Core bindings own the overflow machine, channel measurement, and
  // `ResizeObserver`; Svelte owns the elements.
  import { scrollAreaPrimitive } from "@bevelo/core";
  import type { Snippet } from "svelte";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte.js";
  import Describe from "./describe.svelte";
  import type { Child } from "@bevelo/core";

  let {
    label = undefined, type = undefined, scrollHideDelay = undefined, dir = undefined,
    onscroll = undefined, onScroll = undefined, children = undefined, ...rest
  }: Record<string, unknown> & { children?: Snippet | readonly Child[] } = $props();

  // The children prop is the description channel when it is a Child list, a
  // snippet when it is a function.
  const description = $derived(
    Array.isArray(children) ? (children as readonly Child[]) : undefined,
  );
  const snippet = $derived(typeof children === "function" ? children : undefined);

  const _uid = $props.id();
  const handle = usePrimitive(scrollAreaPrimitive, () => ({
    label, type, scrollHideDelay, dir,
    onScroll: onScroll ?? onscroll,
  } as never), _uid);

  const root = $derived(handle.part("root"));
  const viewport = $derived(handle.part("viewport"));
  const content = $derived(handle.part("content"));
  const barX = $derived(handle.part("scrollbar", { scope: "x" }));
  const thumbX = $derived(handle.part("thumb", { scope: "x" }));
  const barY = $derived(handle.part("scrollbar", { scope: "y" }));
  const thumbY = $derived(handle.part("thumb", { scope: "y" }));
  const corner = $derived(handle.part("corner"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>{#if viewport}<svelte:element this={viewport.tag} use:bindPartAction={{ handle: handle as never, name: "viewport", revision: handle.revision }} {...partProps(viewport)}>{#if content}<svelte:element this={content.tag} {...partProps(content)}>{#if snippet}{@render snippet()}{/if}{#if description}{#each description as child}<Describe node={child} />{/each}{/if}</svelte:element>{:else}{#if snippet}{@render snippet()}{/if}{#if description}{#each description as child}<Describe node={child} />{/each}{/if}{/if}</svelte:element>{/if}{#if barX}<svelte:element this={barX.tag} use:bindPartAction={{ handle: handle as never, name: "scrollbar", address: { scope: "x" }, revision: handle.revision }} {...partProps(barX)}>{#if thumbX}<svelte:element this={thumbX.tag} use:bindPartAction={{ handle: handle as never, name: "thumb", address: { scope: "x" }, revision: handle.revision }} {...partProps(thumbX)}></svelte:element>{/if}</svelte:element>{/if}{#if barY}<svelte:element this={barY.tag} use:bindPartAction={{ handle: handle as never, name: "scrollbar", address: { scope: "y" }, revision: handle.revision }} {...partProps(barY)}>{#if thumbY}<svelte:element this={thumbY.tag} use:bindPartAction={{ handle: handle as never, name: "thumb", address: { scope: "y" }, revision: handle.revision }} {...partProps(thumbY)}></svelte:element>{/if}</svelte:element>{/if}{#if corner}<svelte:element this={corner.tag} {...partProps(corner)}></svelte:element>{/if}</svelte:element>
{/if}
