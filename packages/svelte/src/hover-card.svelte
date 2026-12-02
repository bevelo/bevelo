<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveHoverCardOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `HoverCard`. `open` is bindable. */
  export interface HoverCardProps
    extends PrimitiveProps<
      PrimitiveHoverCardOptions,
      {
        /** The card's content: a snippet or a description list. */
        children?: Snippet | readonly Child[] | undefined;
        /** Where the card is portalled; the layer root when left out. */
        container?: HTMLElement | (() => HTMLElement | undefined) | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `HoverCard` on the headless path: the primitive
  // owns the open/close delay machine; the anchored-panel binding owns
  // positioning, presence and dismissal; Svelte owns the elements and the
  // portal.
  import { hoverCardPrimitive } from "@bevelo/core";
  import type { PrimitiveHoverCardApi } from "@bevelo/core";
  import { hoverCapability } from "@bevelo/dom";
  import { bindPartAction, usePrimitive, partProps, portal, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let { open = $bindable(), children, container, ...rest }: HoverCardProps = $props();

  const split = $derived(splitOptions(hoverCardPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(hoverCardPrimitive, () => {
    const report = split.options.onOpenChange;
    return {
      ...split.options,
      open,
      children,
      canHover: split.options.canHover ?? hoverCapability,
      onOpenChange: (next: boolean) => {
        open = next;
        report?.(next);
      },
    };
  }, _uid);

  /** The primitive's api: `show`, `hide`, `close`, `isOpen` and `cancel`. */
  export function api(): PrimitiveHoverCardApi {
    return handle.api;
  }

  const target = $derived(typeof container === "function" ? container() : container);
  const description = $derived(Array.isArray(children) ? (children as readonly Child[]) : undefined);
  const snippet = $derived(typeof children === "function" ? children : undefined);

  const root = $derived(handle.part("root"));
  const state = $derived(handle.state as { showing?: boolean });
  const hostStyle = $derived(split.attrs["style"]);
  const mergedStyle = $derived(
    `position:fixed;left:0;top:0;margin:0;${typeof hostStyle === "string" ? hostStyle : ""}`,
  );
</script>

{#if root}
  <svelte:element this={root.tag} use:portal={target} use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, { ...split.attrs, style: mergedStyle })}>{#if state.showing === true}{#if description}{#each description as child}<Describe node={child} />{/each}{:else if snippet}{@render snippet()}{/if}{/if}</svelte:element>
{/if}
