<script lang="ts">
  // The Svelte adapter for `Rating` on the headless path: the primitive owns
  // the half-star machine; the probes (`starIndexForInput`/`starFractionForPress`)
  // are injected from @bevelo/dom; Svelte owns the stars. Read-only stars swap
  // to spans — same part, an element that cannot be activated.
  import { ratingPrimitive } from "@bevelo/core";
  import { bindPartAction, usePrimitive, partProps } from "./headless.svelte.js";
  import HiddenInput from "./hidden-input.svelte";

  const STAR = "★";

  let {
    value = undefined, max = undefined, readOnly = undefined, disabled = undefined,
    allowHalf = undefined, label = undefined, name = undefined,
    onchange = undefined, onvaluechange = undefined,
    onChange = undefined, onValueChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(ratingPrimitive, () => ({
    value: value ?? 0,
    max: max ?? 5,
    readOnly: readOnly === true,
    disabled: disabled === true,
    allowHalf: allowHalf === true,
    label: label ?? "Rating",
    name: name ?? "",
    onChange: onChange ?? onchange,
    onValueChange: onValueChange ?? onvaluechange,
  } as never), _uid);

  const root = $derived(handle.part("root"));
  const state = $derived(handle.state as { max?: number; readOnly?: boolean });
  const input = $derived(handle.part("input") as never);
  const indexes = $derived(Array.from({ length: state.max ?? 5 }, (_, index) => index));
</script>

{#if root}
  <svelte:element this={root.tag} use:bindPartAction={{ handle: handle as never, name: "root", revision: handle.revision }} {...partProps(root, rest)}>{#each indexes as index (index)}{@const star = handle.part("star", { index })}{#if star}<svelte:element this={state.readOnly === true ? "span" : star.tag} {...partProps(star)}>{STAR}</svelte:element>{/if}{/each}<HiddenInput part={input} handle={handle as never} /></svelte:element>
{/if}
