<script lang="ts">
  // The Svelte adapter for `Drawer` on the headless path: the primitive owns
  // the open graph and the swipe math; core's modal-panel binding owns the
  // layer, the focus trap and the scroll lock; Svelte owns the elements and
  // the pointer capture the swipe needs.
  import { drawerPrimitive } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import type { Snippet } from "svelte";
  import { bindPartAction, usePrimitive, partProps, portal } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let {
    open = undefined, defaultOpen = undefined, modal = undefined,
    dismissible = true, initialFocus = undefined, label = undefined,
    id = undefined, description: descriptionText = undefined,
    side = undefined, size = undefined, swipeToDismiss = undefined,
    handleLabel = undefined, closeLabel = undefined, dismissThreshold = undefined,
    reducedMotion = undefined, children = undefined,
    onopenchange = undefined, onOpenChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(drawerPrimitive, () => ({
    open, defaultOpen, modal,
    dismissible: dismissible ?? true,
    initialFocus, label, id,
    description: descriptionText,
    side, size, swipeToDismiss, handleLabel, closeLabel, dismissThreshold,
    reducedMotion,
    onOpenChange: onOpenChange ?? onopenchange,
  } as never), _uid);

  const description = $derived(
    Array.isArray(children) ? (children as readonly Child[]) : undefined,
  );
  const snippet = $derived(typeof children === "function" ? (children as Snippet) : undefined);

  const root = $derived(handle.part("root"));
  const backdrop = $derived(handle.part("backdrop"));
  const grabber = $derived(handle.part("handle"));
  const title = $derived(handle.part("title"));
  const descriptionPart = $derived(handle.part("description"));
  const content = $derived(handle.part("content"));
  const panelContent = $derived(handle.part("panel-content"));
  const close = $derived(handle.part("close"));
</script>

{#if backdrop}
  <svelte:element this={backdrop.tag} use:portal use:bindPartAction={{ handle: handle as never, name: "backdrop", revision: handle.revision }} {...partProps(backdrop)}></svelte:element>
{/if}
{#if root}
  <svelte:element this={root.tag} use:portal use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>{#if grabber}<svelte:element this={grabber.tag} use:bindPartAction={{ handle: handle as never, name: "handle", revision: handle.revision }} {...partProps(grabber)}></svelte:element>{/if}{#if title}<svelte:element this={title.tag} {...partProps(title)}>{label as string ?? ""}</svelte:element>{/if}{#if descriptionPart}<svelte:element this={descriptionPart.tag} {...partProps(descriptionPart)}>{descriptionText as string ?? ""}</svelte:element>{/if}{#if content}<svelte:element this={content.tag} {...partProps(content)}>{#if description}{#each description as child}<Describe node={child} />{/each}{:else if snippet}{@render snippet()}{/if}</svelte:element>{/if}{#if panelContent}<svelte:element this={panelContent.tag} {...partProps(panelContent)}></svelte:element>{/if}{#if close}<svelte:element this={close.tag} {...partProps(close)}>×</svelte:element>{/if}</svelte:element>
{/if}
