<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveScrollAreaOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `ScrollArea`. */
  export interface ScrollAreaProps
    extends PrimitiveProps<
      PrimitiveScrollAreaOptions,
      {
        /** The scrolling content: a snippet or a description list. */
        children?: Snippet | readonly Child[] | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `ScrollArea` on the headless path: the primitive
  // and its Core bindings own the overflow machine, channel measurement, and
  // `ResizeObserver`; Svelte owns the elements.
  import { scrollAreaPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let { children, ...rest }: ScrollAreaProps = $props();

  const split = $derived(splitOptions(scrollAreaPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(scrollAreaPrimitive, () => split.options, _uid);

  const root = $derived(handle.part("root"));
  const viewport = $derived(handle.part("viewport"));
  const content = $derived(handle.part("content"));
  const barX = $derived(handle.part("scrollbar", { scope: "x" }));
  const thumbX = $derived(handle.part("thumb", { scope: "x" }));
  const barY = $derived(handle.part("scrollbar", { scope: "y" }));
  const thumbY = $derived(handle.part("thumb", { scope: "y" }));
  const corner = $derived(handle.part("corner"));
</script>

{#snippet body()}{#if Array.isArray(children)}{#each children as child}<Describe node={child} />{/each}{:else if typeof children === "function"}{@render children()}{/if}{/snippet}

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#if viewport}<svelte:element this={viewport.tag} use:bindPartAction={{ handle, name: "viewport", revision: handle.revision }} {...partProps(viewport)}>{#if content}<svelte:element this={content.tag} {...partProps(content)}>{@render body()}</svelte:element>{:else}{@render body()}{/if}</svelte:element>{/if}{#if barX}<svelte:element this={barX.tag} use:bindPartAction={{ handle, name: "scrollbar", address: { scope: "x" }, revision: handle.revision }} {...partProps(barX)}>{#if thumbX}<svelte:element this={thumbX.tag} use:bindPartAction={{ handle, name: "thumb", address: { scope: "x" }, revision: handle.revision }} {...partProps(thumbX)}></svelte:element>{/if}</svelte:element>{/if}{#if barY}<svelte:element this={barY.tag} use:bindPartAction={{ handle, name: "scrollbar", address: { scope: "y" }, revision: handle.revision }} {...partProps(barY)}>{#if thumbY}<svelte:element this={thumbY.tag} use:bindPartAction={{ handle, name: "thumb", address: { scope: "y" }, revision: handle.revision }} {...partProps(thumbY)}></svelte:element>{/if}</svelte:element>{/if}{#if corner}<svelte:element this={corner.tag} {...partProps(corner)}></svelte:element>{/if}</svelte:element>
{/if}
