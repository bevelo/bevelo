<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveDialogOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";
  import type { OverlayController, OverlaySnippetProps } from "./overlay.svelte.js";

  /** Props for `Dialog`. `open` is bindable. */
  export interface DialogProps
    extends PrimitiveProps<
      PrimitiveDialogOptions,
      {
        /** Renders the alert configuration: not dismissible by default, with Cancel and Confirm. */
        alert?: boolean | undefined;
        /** The panel's content: a snippet, which receives `{ payload, close }`, or a description list. */
        children?: Snippet | Snippet<[OverlaySnippetProps]> | readonly Child[] | undefined;
        /** Opens the dialog from anywhere, with a payload; `open()` resolves with the value it closed with. */
        controller?: OverlayController<unknown, unknown> | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Dialog` and `AlertDialog` on the headless path:
  // Core owns the open graph, dismissal policy, focus trap, scroll lock, and
  // layer stacking via `bindPartAction`; Svelte owns the elements and portal.
  // The visible title and the two answers read their text from the parts, so
  // `label`, `cancelLabel` and `confirmLabel` carry the primitive's defaults.
  import { alertDialogPrimitive, dialogPrimitive } from "@bevelo/core/primitives/dialog";
  import { bindPartAction, usePrimitive, partProps, portal, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";
  import type { PrimitiveDialogApi, PrimitiveDialogReason } from "@bevelo/core/primitives/dialog";
  import { useOverlay } from "./overlay.svelte.js";

  let { alert = false, open = $bindable(), children, controller, ...rest }: DialogProps = $props();

  // The configuration is read once: an instance cannot change family.
  // svelte-ignore state_referenced_locally
  const primitive = alert === true ? alertDialogPrimitive : dialogPrimitive;
  const split = $derived(splitOptions(primitive, rest));
  const _uid = $props.id();
  let api: PrimitiveDialogApi | undefined;
  // svelte-ignore state_referenced_locally
  const overlay = useOverlay(controller, {
    isOpen: () => api?.isOpen() ?? false,
    request: (next, reason) => {
      if (next) api?.open(reason as PrimitiveDialogReason);
      else api?.close(reason as PrimitiveDialogReason);
    },
  });
  const handle = usePrimitive(primitive, () => {
    const report = split.options.onOpenChange;
    return {
      ...split.options,
      open,
      children,
      onOpenChange: (next, details) => {
        report?.(next, details);
        if (!details.canceled) {
          open = next;
          overlay.connection.report(next, details.reason);
        }
      },
    };
  }, _uid);
  api = handle.api as PrimitiveDialogApi;
  overlay.connection.attach();

  const root = $derived(handle.part("root"));
  const content = $derived(handle.part("content"));
  const panel = $derived(handle.part("panel"));
  const title = $derived(handle.part("title"));
  const descriptionPart = $derived(handle.part("description"));
  const cancel = $derived(handle.part("cancel"));
  const confirm = $derived(handle.part("confirm"));
  const actions = $derived(handle.part("actions"));
  const backdrop = $derived(handle.part("backdrop"));

  const descriptionList = $derived(Array.isArray(children) ? (children as readonly Child[]) : undefined);
  const snippet = $derived(typeof children === "function" ? (children as Snippet<[OverlaySnippetProps]>) : undefined);
  const textOf = (part: typeof title, key: string): string =>
    String((part?.state as Record<string, unknown> | undefined)?.[key] ?? "");
</script>

{#if backdrop}
  <svelte:element this={backdrop.tag} use:portal use:bindPartAction={{ handle, name: "backdrop", revision: handle.revision }} {...partProps(backdrop)}></svelte:element>
{/if}
{#if root}
  <svelte:element this={root.tag} use:portal use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, split.attrs)}>{#if content}<svelte:element this={content.tag} {...partProps(content)}>{#if snippet}{@render snippet(overlay.scope)}{/if}</svelte:element>{/if}{#if panel}<svelte:element this={panel.tag} {...partProps(panel)}></svelte:element>{/if}{#if title}<svelte:element this={title.tag} {...partProps(title)}>{textOf(title, "label")}</svelte:element>{/if}{#if descriptionPart}<svelte:element this={descriptionPart.tag} {...partProps(descriptionPart)}>{textOf(descriptionPart, "text")}</svelte:element>{/if}{#if descriptionList}{#each descriptionList as child}<Describe node={child} />{/each}{/if}{#if alert === true && actions}<svelte:element this={actions.tag} {...partProps(actions)}>{#if cancel}<svelte:element this={cancel.tag} {...partProps(cancel)}>{textOf(cancel, "label")}</svelte:element>{/if}{#if confirm}<svelte:element this={confirm.tag} {...partProps(confirm)}>{textOf(confirm, "label")}</svelte:element>{/if}</svelte:element>{/if}</svelte:element>
{/if}
