<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PrimitiveLabelOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Label`. */
  export interface LabelProps
    extends PrimitiveProps<
      PrimitiveLabelOptions,
      {
        /** The label's content; the `label` text when left out. */
        children?: Snippet | undefined;
        /** The required marker's content; the primitive's marker text when left out. */
        requiredMarker?: string | Snippet | undefined;
      },
      HTMLLabelElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Label` on the headless path: the primitive owns the
  // association and the required marker; Svelte owns the elements.
  import { labelPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  let { children, requiredMarker, ...rest }: LabelProps = $props();

  const split = $derived(splitOptions(labelPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(labelPrimitive, () => split.options, _uid);
  const root = $derived(handle.part("root"));
  const marker = $derived(handle.part("marker"));
  const state = $derived(handle.state as { text?: string; marker?: string });
  const markerContent = $derived(requiredMarker ?? state.marker ?? "");
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#if children}{@render children()}{:else}{state.text ?? ""}{/if}{#if marker}<svelte:element this={marker.tag} {...partProps(marker)}>{#if typeof markerContent === "function"}{@render markerContent()}{:else}{markerContent}{/if}</svelte:element>{/if}</svelte:element>
{/if}
