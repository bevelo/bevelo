<script module lang="ts">
  // @stable — follows semver.
  import type { PrimitiveSeparatorOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Separator`. */
  export interface SeparatorProps extends PrimitiveProps<PrimitiveSeparatorOptions, object, HTMLDivElement> {}
</script>

<script lang="ts">
  // The Svelte adapter for `Separator` on the headless path: the primitive owns
  // the role, orientation and name; Svelte owns the one element.
  import { separatorPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  let { ...rest }: SeparatorProps = $props();

  const split = $derived(splitOptions(separatorPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(separatorPrimitive, () => split.options, _uid);
  const root = $derived(handle.part("root"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}></svelte:element>
{/if}
