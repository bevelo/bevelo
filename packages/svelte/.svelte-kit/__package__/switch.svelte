<script lang="ts">
  // The Svelte adapter for `Switch` on the headless path: the primitive owns
  // the toggle machine; Svelte owns the elements. A labelled switch wraps the
  // control in the label part so the text activates it.
  import { switchPrimitive } from "@bevelo/core";
  import type { Child } from "@bevelo/core";
  import { usePrimitive, partProps } from "./headless.svelte";
  import Describe from "./describe.svelte";
  import HiddenInput from "./hidden-input.svelte";

  let {
    checked = undefined, defaultChecked = undefined, disabled = undefined,
    readOnly = undefined, invalid = undefined, label = undefined,
    ariaLabel = undefined, labelledBy = undefined, name = undefined,
    value = undefined, form = undefined, indicator = undefined,
    children = undefined, onchange = undefined, oncheckedchange = undefined,
    onChange = undefined, onCheckedChange = undefined, ...rest
  }: Record<string, unknown> = $props();

  const _uid = $props.id();
  const handle = usePrimitive(switchPrimitive, () => ({
    checked, defaultChecked, disabled, readOnly, invalid, label, ariaLabel,
    labelledBy, name, value, form,
    indicator: indicator !== undefined,
    onChange: onChange ?? onchange,
    onCheckedChange: onCheckedChange ?? oncheckedchange,
  } as never), _uid);

  const root = $derived(handle.part("root"));
  const labelPart = $derived(handle.part("label"));
  const labelText = $derived(handle.part("label-text"));
  const thumb = $derived(handle.part("thumb"));
  const input = $derived(handle.part("input") as never);
  const state = $derived(handle.state as { labelled?: boolean });
  const mark = $derived(indicator !== undefined ? indicator : (typeof children === "function" ? children : undefined));
  const markDescription = $derived(
    Array.isArray(mark) && mark.every((c) => c === null || typeof c !== "function") ? (mark as readonly Child[]) : undefined,
  );
</script>

{#if root}
  {@const control = root}
  {#if state.labelled === true && labelPart}
    <svelte:element this={labelPart.tag} {...partProps(labelPart, rest)}>{#if labelText}<svelte:element this={labelText.tag} {...partProps(labelText)}>{label as string}</svelte:element>{/if}<svelte:element this={control.tag} {...partProps(control)}>{#if thumb}<svelte:element this={thumb.tag} {...partProps(thumb)}>{#if markDescription}{#each markDescription as child}<Describe node={child} />{/each}{:else if typeof mark === "function"}{@render (mark as never)()}{/if}</svelte:element>{/if}<HiddenInput part={input} handle={handle as never} /></svelte:element></svelte:element>
  {:else}
    <svelte:element this={control.tag} {...partProps(control, rest)}>{#if thumb}<svelte:element this={thumb.tag} {...partProps(thumb)}>{#if markDescription}{#each markDescription as child}<Describe node={child} />{/each}{:else if typeof mark === "function"}{@render (mark as never)()}{/if}</svelte:element>{/if}<HiddenInput part={input} handle={handle as never} /></svelte:element>
  {/if}
{/if}
