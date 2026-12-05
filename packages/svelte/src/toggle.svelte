<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveToggleOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Toggle`. `pressed` is bindable. */
  export interface ToggleProps
    extends PrimitiveProps<
      PrimitiveToggleOptions,
      {
        /** The mark before the label: a snippet or a description list. */
        icon?: Snippet | readonly Child[] | undefined;
        /** The mark, when `icon` is not given. */
        children?: Snippet | undefined;
      },
      HTMLButtonElement
    > {}
</script>

<script lang="ts">
  import type { ChangeDetails } from "@bevelo/core";
  // The Svelte adapter for `Toggle` on the headless path: the primitive owns
  // the pressed machine; Svelte owns the one element. The icon prop is the
  // description channel when it is a Child list.
  import { togglePrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";

  let { pressed = $bindable(), icon, children, ...rest }: ToggleProps = $props();

  const split = $derived(splitOptions(togglePrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(togglePrimitive, () => {
    const report = split.options.onChange;
    return {
      ...split.options,
      pressed,
      label: split.options.label ?? "",
      onChange: (next: boolean, details: ChangeDetails) => {
        report?.(next, details as never);
        if (!details.canceled) pressed = next;
      },
    };
  }, _uid);

  const root = $derived(handle.part("root"));
  const iconPart = $derived(handle.part("icon"));
  const mark = $derived(icon ?? children);
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#if mark !== undefined && iconPart}<svelte:element this={iconPart.tag} {...partProps(iconPart)}>{#if Array.isArray(mark)}{#each mark as child}<Describe node={child} />{/each}{:else if typeof mark === "function"}{@render mark()}{/if}</svelte:element>{/if}{split.options.label ?? ""}</svelte:element>
{/if}
