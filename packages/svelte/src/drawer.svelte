<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveDrawerOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";
  import type { OverlayController, OverlaySnippetProps } from "./overlay.svelte.js";

  /** Props for `Drawer`. `open` is bindable. */
  export interface DrawerProps
    extends PrimitiveProps<
      PrimitiveDrawerOptions,
      {
        /** The panel's content: a snippet, which receives `{ payload, close }`, or a description list. */
        children?: Snippet | Snippet<[OverlaySnippetProps]> | readonly Child[] | undefined;
        /** Opens the drawer from anywhere; `open()` resolves with the value it closed with. */
        controller?: OverlayController<unknown, unknown> | undefined;
        /** The close button's content; `closeLabel` stays its accessible name. */
        closeIcon?: string | Snippet | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Drawer` on the headless path: the primitive owns
  // the open graph and the swipe math; core's modal-panel binding owns the
  // layer, the focus trap and the scroll lock; Svelte owns the elements and
  // the pointer capture the swipe needs.
  import { drawerPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, portal, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  import type { PrimitiveDrawerApi, PrimitiveDrawerDismissReason } from "@bevelo/core";
  import { useOverlay } from "./overlay.svelte.js";

  let { open = $bindable(), children, closeIcon = "×", controller, ...rest }: DrawerProps = $props();

  const split = $derived(splitOptions(drawerPrimitive, rest));
  const _uid = $props.id();
  let api: PrimitiveDrawerApi | undefined;
  // svelte-ignore state_referenced_locally
  const overlay = useOverlay(controller, {
    isOpen: () => api?.isOpen() ?? false,
    request: (next, reason) => {
      if (next) api?.open();
      else api?.closeWith(reason as PrimitiveDrawerDismissReason);
    },
  });
  const handle = usePrimitive(drawerPrimitive, () => {
    const report = split.options.onOpenChange;
    return {
      ...split.options,
      open,
      children,
      onOpenChange: (next, reason) => {
        open = next;
        report?.(next, reason);
        overlay.connection.report(next, reason);
      },
    };
  }, _uid);
  api = handle.api;
  overlay.connection.attach();

  const description = $derived(Array.isArray(children) ? (children as readonly Child[]) : undefined);
  const snippet = $derived(typeof children === "function" ? (children as Snippet<[OverlaySnippetProps]>) : undefined);

  const root = $derived(handle.part("root"));
  const backdrop = $derived(handle.part("backdrop"));
  const grabber = $derived(handle.part("handle"));
  const title = $derived(handle.part("title"));
  const descriptionPart = $derived(handle.part("description"));
  const content = $derived(handle.part("content"));
  const panelContent = $derived(handle.part("panel-content"));
  const close = $derived(handle.part("close"));
  const titleText = $derived((title?.state as { label?: string } | undefined)?.label ?? "");
  const descriptionText = $derived(
    (descriptionPart?.state as { description?: string } | undefined)?.description ?? "",
  );
</script>

{#if backdrop}
  <svelte:element this={backdrop.tag} use:portal use:bindPartAction={{ handle, name: "backdrop", revision: handle.revision }} {...partProps(backdrop)}></svelte:element>
{/if}
{#if root}
  <svelte:element this={root.tag} use:portal use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>{#if grabber}<svelte:element this={grabber.tag} use:bindPartAction={{ handle, name: "handle", revision: handle.revision }} {...partProps(grabber)}></svelte:element>{/if}{#if title}<svelte:element this={title.tag} {...partProps(title)}>{titleText}</svelte:element>{/if}{#if descriptionPart}<svelte:element this={descriptionPart.tag} {...partProps(descriptionPart)}>{descriptionText}</svelte:element>{/if}{#if content}<svelte:element this={content.tag} {...partProps(content)}>{#if description}{#each description as child}<Describe node={child} />{/each}{:else if snippet}{@render snippet(overlay.scope)}{/if}</svelte:element>{/if}{#if panelContent}<svelte:element this={panelContent.tag} {...partProps(panelContent)}></svelte:element>{/if}{#if close}<svelte:element this={close.tag} {...partProps(close)}>{#if typeof closeIcon === "function"}{@render closeIcon()}{:else}{closeIcon}{/if}</svelte:element>{/if}</svelte:element>
{/if}
