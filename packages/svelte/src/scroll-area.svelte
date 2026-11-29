<script lang="ts">
  // The Svelte adapter for `ScrollArea` on the headless path: the primitive
  // owns the overflow machine; the channel probe measures the viewport and
  // sizes the thumbs; Svelte owns the elements. Resizes re-sync the machine.
  import { scrollAreaPrimitive } from "@ui-kit/core";
  import { createScrollAreaChannel } from "@ui-kit/dom";
  import { onDestroy, type Snippet } from "svelte";
  import { usePrimitive, partProps } from "./headless.svelte";
  import Describe from "./describe.svelte";
  import type { Child } from "@ui-kit/core";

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

  const handle = usePrimitive(scrollAreaPrimitive, () => ({
    label, type, scrollHideDelay, dir,
    onScroll: onScroll ?? onscroll,
  } as never));

  const api = handle.api as {
    attach(channel: unknown): void;
    sync(): void;
  };

  let viewportNode = $state<HTMLElement | null>(null);
  let trackXNode = $state<HTMLElement | null>(null);
  let trackYNode = $state<HTMLElement | null>(null);
  let thumbXNode = $state<HTMLElement | null>(null);
  let thumbYNode = $state<HTMLElement | null>(null);

  const channel = createScrollAreaChannel({
    viewport: () => viewportNode,
    track: (axis: "x" | "y") => (axis === "x" ? trackXNode : trackYNode),
    thumb: (axis: "x" | "y") => (axis === "x" ? thumbXNode : thumbYNode),
  });

  let observer: ResizeObserver | null = null;

  $effect(() => {
    handle.revision;
    api.attach(channel);
    const node = viewportNode;
    if (node !== null) {
      api.sync();
      if (typeof ResizeObserver !== "undefined" && observer === null) {
        observer = new ResizeObserver(() => {
          api.sync();
        });
        observer.observe(node);
      }
    }
  });

  onDestroy(() => {
    observer?.disconnect();
    observer = null;
    api.attach(null);
  });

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
  <svelte:element this={root.tag} {...partProps(root, rest)}>{#if viewport}<svelte:element this={viewport.tag} bind:this={viewportNode} {...partProps(viewport)}>{#if content}<svelte:element this={content.tag} {...partProps(content)}>{#if snippet}{@render snippet()}{/if}{#if description}{#each description as child}<Describe node={child} />{/each}{/if}</svelte:element>{:else}{#if snippet}{@render snippet()}{/if}{#if description}{#each description as child}<Describe node={child} />{/each}{/if}{/if}</svelte:element>{/if}{#if barX}<svelte:element this={barX.tag} bind:this={trackXNode} {...partProps(barX)}>{#if thumbX}<svelte:element this={thumbX.tag} bind:this={thumbXNode} {...partProps(thumbX)}></svelte:element>{/if}</svelte:element>{/if}{#if barY}<svelte:element this={barY.tag} bind:this={trackYNode} {...partProps(barY)}>{#if thumbY}<svelte:element this={thumbY.tag} bind:this={thumbYNode} {...partProps(thumbY)}></svelte:element>{/if}</svelte:element>{/if}{#if corner}<svelte:element this={corner.tag} {...partProps(corner)}></svelte:element>{/if}</svelte:element>
{/if}
