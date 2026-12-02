<script lang="ts">
  // The Svelte adapter for `Sheet` on the headless path: `sheetPrimitive` owns
  // detents, drag gestures, layer, focus trap, and scroll lock; Svelte attaches
  // bindings via `use:bindPartAction` and teleports via `use:portal`.
  import { isDescriptionList } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import { sheetPrimitive } from "@bevelo/core/primitives/sheet";
  import type { PrimitiveSheetApi } from "@bevelo/core/primitives/sheet";
  import type { Snippet } from "svelte";
  import { bindPartAction, usePrimitive, partProps, portal } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let {
    open = undefined,
    defaultOpen = undefined,
    modal = true,
    dismissible = true,
    initialFocus = "first",
    label = "Sheet",
    id = undefined,
    description: descriptionText = "",
    children = undefined,
    side = "bottom",
    detents = undefined,
    defaultDetent = 0,
    dismissDistance = undefined,
    flickVelocity = undefined,
    expandOnScroll = true,
    handleLabel = "Drag to close",
    closeLabel = "Close",
    reducedMotion = undefined,
    onOpenChange = undefined,
    onopenchange = undefined,
    onDismiss = undefined,
    ondismiss = undefined,
    onDetentChange = undefined,
    ondetentchange = undefined,
    controller = undefined,
    style: hostStyle = undefined,
    ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(
    sheetPrimitive as never,
    () => {
      const options: Record<string, unknown> = {
        modal: modal ?? true,
        dismissible: dismissible ?? true,
        initialFocus: initialFocus ?? "first",
        label: label ?? "Sheet",
        description: descriptionText ?? "",
        side: side ?? "bottom",
        defaultDetent: defaultDetent ?? 0,
        expandOnScroll: expandOnScroll ?? true,
        handleLabel: handleLabel ?? "Drag to close",
        closeLabel: closeLabel ?? "Close",
      };
      if (open !== undefined) options["open"] = open;
      if (defaultOpen !== undefined) options["defaultOpen"] = defaultOpen;
      if (id !== undefined) options["id"] = id;
      if (detents !== undefined) options["detents"] = detents;
      if (dismissDistance !== undefined) options["dismissDistance"] = dismissDistance;
      if (flickVelocity !== undefined) options["flickVelocity"] = flickVelocity;
      if (reducedMotion !== undefined) options["reducedMotion"] = reducedMotion;
      const openChange = onOpenChange ?? onopenchange;
      const dismiss = onDismiss ?? ondismiss;
      const detentChange = onDetentChange ?? ondetentchange;
      if (openChange !== undefined) options["onOpenChange"] = openChange;
      if (dismiss !== undefined) options["onDismiss"] = dismiss;
      if (detentChange !== undefined) options["onDetentChange"] = detentChange;
      return options;
    },
    _uid,
  );

  const api = handle.api as PrimitiveSheetApi;
  $effect(() => {
    const controllerBridge = controller as { api?: PrimitiveSheetApi } | undefined;
    if (controllerBridge === undefined) return;
    controllerBridge.api = api;
    return () => {
      delete controllerBridge.api;
    };
  });

  const descriptionList = $derived(isDescriptionList(children) ? (children as readonly Child[]) : undefined);
  const snippet = $derived(typeof children === "function" ? (children as Snippet) : undefined);

  const backdrop = $derived(handle.part("backdrop"));
  const root = $derived(handle.part("root"));
  const grabber = $derived(handle.part("handle"));
  const body = $derived(handle.part("body"));
  const content = $derived(handle.part("content"));
  const panelContent = $derived(handle.part("panel-content"));
  const title = $derived(handle.part("title"));
  const descriptionPart = $derived(handle.part("description"));
  const close = $derived(handle.part("close"));

  const mergedStyle = $derived.by(() => {
    const base = typeof root?.attrs["style"] === "string" ? root.attrs["style"] : "";
    const extra = typeof hostStyle === "string" ? hostStyle : "";
    if (base === "" && extra === "") return undefined;
    if (base === "") return extra;
    if (extra === "") return base;
    return `${base}; ${extra}`;
  });

  const hostMerged = $derived(
    mergedStyle === undefined ? rest : { ...rest, style: mergedStyle },
  );
</script>

{#if backdrop}
  <svelte:element this={backdrop.tag} use:portal use:bindPartAction={{ handle: handle as never, name: "backdrop", revision: handle.revision }} {...partProps(backdrop)}></svelte:element>
{/if}
{#if root}
  <svelte:element this={root.tag} use:portal use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, hostMerged)}>
    {#if grabber}<svelte:element this={grabber.tag} use:bindPartAction={{ handle: handle as never, name: "handle", revision: handle.revision }} {...partProps(grabber)}></svelte:element>{/if}
    {#if body}
      <svelte:element this={body.tag} {...partProps(body)}>
        {#if content}
          <svelte:element this={content.tag} {...partProps(content)}>
            {#if snippet}{@render snippet()}{/if}
          </svelte:element>
        {/if}
        {#if descriptionList}{#each descriptionList as child}<Describe node={child} />{/each}{/if}
      </svelte:element>
    {/if}
    {#if panelContent}<svelte:element this={panelContent.tag} {...partProps(panelContent)}></svelte:element>{/if}
    {#if title}<svelte:element this={title.tag} {...partProps(title)}>{(label as string | undefined) ?? "Sheet"}</svelte:element>{/if}
    {#if descriptionPart}<svelte:element this={descriptionPart.tag} {...partProps(descriptionPart)}>{(descriptionText as string | undefined) ?? ""}</svelte:element>{/if}
    {#if close}<svelte:element this={close.tag} {...partProps(close)}>×</svelte:element>{/if}
  </svelte:element>
{/if}
