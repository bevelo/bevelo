<script lang="ts">
  // The Svelte adapter for `Rating` on the headless path: the primitive owns
  // the half-star machine; the probes (`starIndexForInput`/`starFractionForPress`)
  // are injected from @ui-kit/dom; Svelte owns the stars. Read-only stars swap
  // to spans — same part, an element that cannot be activated.
  import { ratingPrimitive } from "@ui-kit/core";
  import { ratingStarIndexForInput, ratingStarFractionForPress } from "@ui-kit/dom";
  import { usePrimitive, partProps } from "./headless.svelte";
  import HiddenInput from "./hidden-input.svelte";

  const STAR = "★";

  let {
    value = undefined, max = undefined, readOnly = undefined, disabled = undefined,
    allowHalf = undefined, label = undefined, name = undefined,
    onchange = undefined, onvaluechange = undefined,
    onChange = undefined, onValueChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const handle = usePrimitive(ratingPrimitive, () => ({
    value: value ?? 0,
    max: max ?? 5,
    readOnly: readOnly === true,
    disabled: disabled === true,
    allowHalf: allowHalf === true,
    label: label ?? "Rating",
    name: name ?? "",
    starIndexForInput: ratingStarIndexForInput,
    starFractionForPress: ratingStarFractionForPress,
    onChange: onChange ?? onchange,
    onValueChange: onValueChange ?? onvaluechange,
  } as never));

  const root = $derived(handle.part("root"));
  const state = $derived(handle.state as { max?: number; readOnly?: boolean });
  const input = $derived(handle.part("input") as never);
  const indexes = $derived(Array.from({ length: state.max ?? 5 }, (_, index) => index));
</script>

{#if root}
  <svelte:element this={root.tag} {...partProps(root, rest)}>{#each indexes as index (index)}{@const star = handle.part("star", { index })}{#if star}<svelte:element this={state.readOnly === true ? "span" : star.tag} {...partProps(star)}>{STAR}</svelte:element>{/if}{/each}<HiddenInput part={input} handle={handle as never} /></svelte:element>
{/if}
