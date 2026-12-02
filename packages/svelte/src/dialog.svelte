<script lang="ts">
  // The Svelte adapter for `Dialog` and `AlertDialog` on the headless path:
  // Core owns the open graph, dismissal policy, focus trap, scroll lock, and
  // layer stacking via `bindPartAction`; Svelte owns the elements and portal.
  import { alertDialogPrimitive, dialogPrimitive } from "@bevelo/core/primitives/dialog";
  import type { Child } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps, portal } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let {
    alert = false,
    open = undefined,
    defaultOpen = undefined,
    modal = true,
    dismissible = undefined,
    initialFocus = "first",
    label = undefined,
    id = "",
    description = "",
    confirmLabel = undefined,
    cancelLabel = undefined,
    children = undefined,
    onopenchange = undefined,
    onOpenChange = undefined,
    ondismissattempt = undefined,
    onDismissAttempt = undefined,
    onconfirm = undefined,
    onConfirm = undefined,
    oncancel = undefined,
    onCancel = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const primitive = alert === true ? alertDialogPrimitive : dialogPrimitive;
  const dismissibleDefault = alert === true ? false : true;
  const _uid = $props.id();
  const handle = usePrimitive(primitive as never, () => ({
    open,
    defaultOpen,
    modal,
    dismissible: dismissible ?? dismissibleDefault,
    initialFocus,
    label: label ?? (alert === true ? "Alert" : "Dialog"),
    id,
    description,
    confirmLabel,
    cancelLabel,
    onOpenChange: onOpenChange ?? onopenchange,
    onDismissAttempt: onDismissAttempt ?? ondismissattempt,
    onConfirm: onConfirm ?? onconfirm,
    onCancel: onCancel ?? oncancel,
  } as never), _uid);

  const root = $derived(handle.part("root"));
  const content = $derived(handle.part("content"));
  const panel = $derived(handle.part("panel"));
  const title = $derived(handle.part("title"));
  const descriptionPart = $derived(handle.part("description"));
  const cancel = $derived(handle.part("cancel"));
  const confirm = $derived(handle.part("confirm"));
  const actions = $derived(handle.part("actions"));
  const backdrop = $derived(handle.part("backdrop"));

  const descriptionList = $derived(
    Array.isArray(children) && children.every((c) => c === null || typeof c !== "function")
      ? (children as readonly Child[])
      : undefined,
  );
  const snippet = $derived(typeof children === "function" ? children : undefined);
  const labelText = $derived((label as string | undefined) ?? (alert === true ? "Alert" : "Dialog"));
</script>

{#if backdrop}
  <svelte:element this={backdrop.tag} use:portal use:bindPartAction={{ handle: handle as never, name: "backdrop", revision: handle.revision }} {...partProps(backdrop)}></svelte:element>
{/if}
{#if root}
  <svelte:element this={root.tag} use:portal use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>{#if content}<svelte:element this={content.tag} {...partProps(content)}>{#if snippet}{@render (snippet as never)()}{/if}</svelte:element>{/if}{#if panel}<svelte:element this={panel.tag} {...partProps(panel)}></svelte:element>{/if}{#if title}<svelte:element this={title.tag} {...partProps(title)}>{labelText}</svelte:element>{/if}{#if descriptionPart}<svelte:element this={descriptionPart.tag} {...partProps(descriptionPart)}>{description as string}</svelte:element>{/if}{#if descriptionList}{#each descriptionList as child}<Describe node={child} />{/each}{/if}{#if alert === true && actions}<svelte:element this={actions.tag} {...partProps(actions)}>{#if cancel}<svelte:element this={cancel.tag} {...partProps(cancel)}>{(cancelLabel as string | undefined) ?? "Cancel"}</svelte:element>{/if}{#if confirm}<svelte:element this={confirm.tag} {...partProps(confirm)}>{(confirmLabel as string | undefined) ?? "Confirm"}</svelte:element>{/if}</svelte:element>{/if}</svelte:element>
{/if}
