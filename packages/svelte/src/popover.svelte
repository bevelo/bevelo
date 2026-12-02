<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitivePopoverOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Popover`. `open` is bindable. */
  export interface PopoverProps
    extends PrimitiveProps<
      PrimitivePopoverOptions,
      {
        /** The panel's content: a snippet or a description list. */
        children?: Snippet | readonly Child[] | undefined;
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
  import { bindPartAction, usePrimitive, partProps, portal, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let { open = $bindable(), children, ...rest }: PopoverProps = $props();

  const split = $derived(splitOptions(popoverPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(popoverPrimitive, () => {
    const report = split.options.onOpenChange;
    return {
      ...split.options,
      open,
      children,
      onOpenChange: (next: boolean) => {
        open = next;
        report?.(next);
      },
    };
  }, _uid);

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
  <svelte:element this={root.tag} use:portal use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, { ...split.attrs, style: mergedStyle })}><div data-slot="content">{#if snippet}{@render snippet()}{/if}</div>{#if state.showing === true && description}{#each description as child}<Describe node={child} />{/each}{/if}<div data-slot="panel-content"></div></svelte:element>
{/if}
