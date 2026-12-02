<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { PrimitiveKbdOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Kbd`. */
  export interface KbdProps
    extends PrimitiveProps<
      PrimitiveKbdOptions,
      {
        /** The key content; the chord or the label when left out. */
        children?: Snippet | undefined;
      },
      HTMLElement
    > {}
</script>

<script lang="ts">
  // The Svelte adapter for `Kbd` on the headless path: the primitive owns the
  // chord split; Svelte owns the elements: key, separator, key, in order.
  import { kbdPrimitive } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";

  let { children, ...rest }: KbdProps = $props();

  const split = $derived(splitOptions(kbdPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(kbdPrimitive, () => split.options, _uid);
  const root = $derived(handle.part("root"));
  const state = $derived(handle.state as {
    label?: string;
    keys?: readonly string[];
    separator?: string;
  });
  const chordKeys = $derived(state.keys ?? []);
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, split.attrs)}>{#if children}{@render children()}{:else if chordKeys.length === 0}{state.label ?? ""}{:else}{#each chordKeys as key, index (index)}{#if index > 0}{@const sep = handle.part("separator", { index })}{#if sep}<svelte:element this={sep.tag} {...partProps(sep)}>{state.separator ?? ""}</svelte:element>{/if}{/if}{@const keyPart = handle.part("key", { index })}{#if keyPart}<svelte:element this={keyPart.tag} {...partProps(keyPart)}>{key}</svelte:element>{/if}{/each}{/if}</svelte:element>
{/if}
