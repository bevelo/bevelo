<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child } from "@bevelo/core";
  import type { PrimitiveSheetApi, PrimitiveSheetOptions } from "@bevelo/core/primitives/sheet";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Sheet`. `open` is bindable. */
  export interface SheetProps
    extends PrimitiveProps<
      PrimitiveSheetOptions,
      {
        /** The sheet's body: a snippet or a description list. */
        children?: Snippet | readonly Child[] | undefined;
        /** The close button's content; `closeLabel` stays its accessible name. */
        closeIcon?: string | Snippet | undefined;
        /** Receives the sheet's api while mounted. */
        controller?: { api?: PrimitiveSheetApi } | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Sheet` on the headless path: `sheetPrimitive` owns
  // detents, drag gestures, layer, focus trap, and scroll lock; Svelte attaches
  // bindings via `use:bindPartAction` and teleports via `use:portal`.
  import { isDescriptionList } from "@bevelo/core";
  import { sheetPrimitive } from "@bevelo/core/primitives/sheet";
  import { bindPartAction, usePrimitive, partProps, portal, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let { open = $bindable(), children, closeIcon = "×", controller, ...rest }: SheetProps = $props();

  const split = $derived(splitOptions(sheetPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(sheetPrimitive, () => {
    const report = split.options.onOpenChange;
    return {
      ...split.options,
      open,
      children,
      onOpenChange: (next, reason) => {
        open = next;
        report?.(next, reason);
      },
    };
  }, _uid);

  $effect(() => {
    const bridge = controller;
    if (bridge === undefined) return;
    bridge.api = handle.api;
    return () => {
      delete bridge.api;
    };
  });

  const descriptionList = $derived(isDescriptionList(children) ? (children as readonly Child[]) : undefined);
  const snippet = $derived(typeof children === "function" ? children : undefined);

  const backdrop = $derived(handle.part("backdrop"));
  const root = $derived(handle.part("root"));
  const grabber = $derived(handle.part("handle"));
  const body = $derived(handle.part("body"));
  const content = $derived(handle.part("content"));
  const panelContent = $derived(handle.part("panel-content"));
  const title = $derived(handle.part("title"));
  const descriptionPart = $derived(handle.part("description"));
  const close = $derived(handle.part("close"));
  const titleText = $derived((title?.state as { label?: string } | undefined)?.label ?? "");
  const descriptionText = $derived(
    (descriptionPart?.state as { description?: string } | undefined)?.description ?? "",
  );

  const hostAttrs = $derived.by(() => {
    const base = typeof root?.attrs["style"] === "string" ? root.attrs["style"] : "";
    const extra = typeof split.attrs["style"] === "string" ? split.attrs["style"] : "";
    if (base === "" || extra === "") return split.attrs;
    return { ...split.attrs, style: `${base}; ${extra}` };
  });
</script>

{#if backdrop}
  <svelte:element this={backdrop.tag} use:portal use:bindPartAction={{ handle, name: "backdrop", revision: handle.revision }} {...partProps(backdrop)}></svelte:element>
{/if}
{#if root}
  <svelte:element this={root.tag} use:portal use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, hostAttrs)}>
    {#if grabber}<svelte:element this={grabber.tag} use:bindPartAction={{ handle, name: "handle", revision: handle.revision }} {...partProps(grabber)}></svelte:element>{/if}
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
    {#if title}<svelte:element this={title.tag} {...partProps(title)}>{titleText}</svelte:element>{/if}
    {#if descriptionPart}<svelte:element this={descriptionPart.tag} {...partProps(descriptionPart)}>{descriptionText}</svelte:element>{/if}
    {#if close}<svelte:element this={close.tag} {...partProps(close)}>{#if typeof closeIcon === "function"}{@render closeIcon()}{:else}{closeIcon}{/if}</svelte:element>{/if}
  </svelte:element>
{/if}
