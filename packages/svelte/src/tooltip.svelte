<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveTooltipOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Tooltip`. `open` is bindable. */
  export interface TooltipProps
    extends PrimitiveProps<
      PrimitiveTooltipOptions,
      {
        /** The bubble's content: a snippet in the content part, or a description list in place of `label`. */
        children?: Snippet | readonly Child[] | undefined;
      },
      HTMLDivElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Tooltip` on the headless path: the primitive owns
  // the delay machine; the anchored-panel binding owns positioning, presence
  // and dismissal; Svelte owns the elements and the portal.
  import { tooltipPrimitive } from "@bevelo/core";
  import { hoverCapability } from "@bevelo/dom";
  import { bindPartAction, usePrimitive, partProps, portal, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let { open = $bindable(), children, ...rest }: TooltipProps = $props();

  const split = $derived(splitOptions(tooltipPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(tooltipPrimitive, () => {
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

  const description = $derived(Array.isArray(children) ? (children as readonly Child[]) : undefined);
  const snippet = $derived(typeof children === "function" ? children : undefined);

  const root = $derived(handle.part("root"));
  const content = $derived(handle.part("content"));
  const label = $derived(split.options.label ?? "");
  const hostStyle = $derived(split.attrs["style"]);
  const mergedStyle = $derived(
    `position:fixed;left:0;top:0;margin:0;${typeof hostStyle === "string" ? hostStyle : ""}`,
  );
</script>

{#if root}
  <svelte:element this={root.tag} use:portal use:bindPartAction={{ handle, name: "root", revision: handle.revision }} {...partProps(root, { ...split.attrs, style: mergedStyle, id: split.options.id })}>{#if content}<svelte:element this={content.tag} {...partProps(content)}>{#if snippet}{@render snippet()}{/if}</svelte:element>{/if}{#if description}{#each description as child}<Describe node={child} />{/each}{:else if label !== ""}{label}{/if}</svelte:element>
{/if}
