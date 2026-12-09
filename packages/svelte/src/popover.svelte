<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PositionAnchor, PrimitivePopoverOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";
  import type { OverlayController, OverlaySnippetProps } from "./overlay.svelte.js";

  /** Props for `Popover`. `open` is bindable. */
  export interface PopoverProps
    extends PrimitiveProps<
      PrimitivePopoverOptions,
      {
        /** The panel's content: a snippet, which receives `{ payload, close }`, or a description list. */
        children?: Snippet | Snippet<[OverlaySnippetProps]> | readonly Child[] | undefined;
        /** Opens the panel from detached triggers; it follows whichever trigger opened it. */
        controller?: OverlayController<unknown, unknown> | undefined;
        /** Reported whenever a trigger or `open()` changes the payload the content renders. */
        onPayloadChange?: ((payload: unknown) => void) | undefined;
        /** Where the panel is portalled; the layer root when left out. */
        container?: HTMLElement | (() => HTMLElement | undefined) | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Popover` on the headless path: the primitive owns
  // the open graph; the anchored-panel binding owns positioning, presence and
  // dismissal; Svelte owns the elements and the portal. A press on the trigger
  // is left alone: it decides whether the panel closes.
  import { popoverPrimitive } from "@bevelo/core";
  import type { PrimitivePopoverApi } from "@bevelo/core";
  import { usePrimitive, partProps, portal, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";
  import { useOverlay } from "./overlay.svelte.js";

  let { open = $bindable(), children, controller, onPayloadChange, container, ...rest }: PopoverProps = $props();

  const split = $derived(splitOptions(popoverPrimitive, rest));
  const _uid = $props.id();
  let api: PrimitivePopoverApi | undefined;
  // svelte-ignore state_referenced_locally
  const overlay = useOverlay(controller, {
    isOpen: () => api?.isOpen() ?? false,
    request: (next) => {
      if (next) api?.open();
      else api?.close();
    },
    payloadChanged: (payload) => onPayloadChange?.(payload),
  });
  const handle = usePrimitive(popoverPrimitive, () => {
    const report = split.options.onOpenChange;
    const anchor = split.options.anchor as PositionAnchor | undefined;
    const readAnchor = () => typeof anchor === "function" ? anchor() : anchor;
    return {
      ...split.options,
      ...(controller === undefined
        ? {}
        : { anchor: () => {
            const current = overlay.anchor;
            if (current !== null && current !== undefined) {
              return typeof current === "function" ? current() : current;
            }
            return readAnchor();
          } }),
      open,
      children,
      onOpenChange: (next: boolean) => {
        open = next;
        report?.(next);
        overlay.connection.report(next);
      },
    };
  }, _uid);
  api = handle.api;
  overlay.connection.attach();

  const target = $derived(typeof container === "function" ? container() : container);
  const description = $derived(Array.isArray(children) ? (children as readonly Child[]) : undefined);
  const snippet = $derived(typeof children === "function" ? (children as Snippet<[OverlaySnippetProps]>) : undefined);

  const root = $derived(handle.part("root"));
  const state = $derived(handle.state as { showing?: boolean });
  const hostStyle = $derived(split.attrs["style"]);
  const mergedStyle = $derived(
    `position:fixed;left:0;top:0;margin:0;${typeof hostStyle === "string" ? hostStyle : ""}`,
  );
</script>

{#if root}
  <svelte:element this={root.tag} use:portal={target} {...partProps(root, { ...split.attrs, style: mergedStyle })}><div data-slot="content">{#if snippet}{@render snippet(overlay.scope)}{/if}</div>{#if state.showing === true && description}{#each description as child}<Describe node={child} />{/each}{/if}<div data-slot="panel-content"></div></svelte:element>
{/if}
