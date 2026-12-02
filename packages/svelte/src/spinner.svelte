<script module lang="ts">
  // @stable — follows semver.
  import type { PrimitiveSpinnerOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Spinner`. */
  export interface SpinnerProps extends PrimitiveProps<PrimitiveSpinnerOptions, object, HTMLSpanElement> {}
</script>

<script lang="ts">
  // The Svelte adapter for `Spinner` on the headless path: the primitive owns
  // the size and the label; Svelte owns the elements.
  import { spinnerPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  let { ...rest }: SpinnerProps = $props();

  const split = $derived(splitOptions(spinnerPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(spinnerPrimitive, () => split.options, _uid);
  const root = $derived(handle.part("root"));
  const ring = $derived(handle.part("ring"));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#if ring}<svelte:element this={ring.tag} {...partProps(ring)}></svelte:element>{/if}</svelte:element>
{/if}
