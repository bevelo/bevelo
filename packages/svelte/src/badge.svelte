<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PrimitiveBadgeOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Badge`. */
  export interface BadgeProps
    extends PrimitiveProps<
      PrimitiveBadgeOptions,
      {
        /** The badge content; the label text when left out. */
        children?: Snippet | undefined;
      },
      HTMLSpanElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Badge` on the headless path: the primitive owns the
  // variant and the dot; Svelte owns the elements.
  import { badgePrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  let { children, ...rest }: BadgeProps = $props();

  const split = $derived(splitOptions(badgePrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(badgePrimitive, () => split.options, _uid);
  const root = $derived(handle.part("root"));
  const dotPart = $derived(handle.part("dot"));
  const state = $derived(handle.state as { label?: string });
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#if dotPart}<svelte:element this={dotPart.tag} {...partProps(dotPart)}></svelte:element>{/if}{#if children}{@render children()}{:else}{state.label ?? ""}{/if}</svelte:element>
{/if}
