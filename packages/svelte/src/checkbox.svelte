<script lang="ts">
  // The Svelte adapter for `Checkbox` on the headless path: the primitive owns
  // the toggle machine, the indeterminate tri-state and the carrier; Svelte owns
  // the elements. `renderAsButton` swaps the native shape for a button control,
  // the readOnly-star case: same machine, an element that cannot be activated
  // by form machinery.
  import { checkboxPrimitive } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import { usePrimitive, partProps } from "./headless.svelte.js";
  import Describe from "./describe.svelte";
  import HiddenInput from "./hidden-input.svelte";

  let {
    checked = undefined, defaultChecked = undefined, indeterminate = undefined,
    disabled = undefined, readOnly = undefined, invalid = undefined,
    required = undefined, name = undefined, value = undefined, form = undefined,
    label = undefined, renderAsButton = undefined, indicator = undefined,
    children = undefined, onchange = undefined, oncheckedchange = undefined,
    onChange = undefined, onCheckedChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(checkboxPrimitive, () => ({
    checked, defaultChecked, indeterminate, disabled, readOnly, invalid,
    required, name, value, form, label, renderAsButton,
    indicator: indicator !== undefined,
    onChange: onChange ?? onchange,
    onCheckedChange: onCheckedChange ?? oncheckedchange,
  } as never), _uid);

  const state = $derived(handle.instance.get() as { asButton?: boolean; labelled?: boolean });
  const asButton = $derived(state.asButton === true);
  const root = $derived(handle.part(asButton ? "control" : "root"));
  const labelPart = $derived(handle.part("label"));
  const labelText = $derived(handle.part("label-text"));
  const indicatorPart = $derived(handle.part("indicator"));
  const input = $derived(handle.part("input") as never);
  const mark = $derived(indicator !== undefined ? indicator : (typeof children === "function" ? children : undefined));
  const markDescription = $derived(
    Array.isArray(mark) && mark.every((c) => c === null || typeof c !== "function") ? (mark as readonly Child[]) : undefined,
  );
</script>

{#snippet controlBody()}
  {#if !asButton}<HiddenInput part={input} handle={handle as never} />{/if}{#if indicatorPart}<svelte:element this={indicatorPart.tag} {...partProps(indicatorPart)}>{#if markDescription}{#each markDescription as child}<Describe node={child} />{/each}{:else if typeof mark === "function"}{@render (mark as never)()}{/if}</svelte:element>{/if}
{/snippet}

{#if root}
  {#if state.labelled === true && labelPart}
    <svelte:element this={labelPart.tag} {...partProps(labelPart, rest)}>{#if labelText}<svelte:element this={labelText.tag} {...partProps(labelText)}>{label as string}</svelte:element>{/if}<svelte:element this={root.tag} {...partProps(root)}>{@render controlBody()}</svelte:element></svelte:element>
  {:else}
    <svelte:element this={root.tag} {...partProps(root, rest)}>{@render controlBody()}</svelte:element>
  {/if}
{/if}
