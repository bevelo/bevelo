<script module lang="ts">
  // @stable — follows semver.
  import type { Snippet } from "svelte";
  import type { Child, PrimitiveSwitchOptions } from "@bevelo/core";
  import type { PrimitiveProps } from "./props.js";

  /** Props for `Switch`. `checked` is bindable. */
  export interface SwitchProps
    extends PrimitiveProps<
      PrimitiveSwitchOptions,
      {
        /** The host's mark inside the thumb: a snippet or a description list. */
        indicator?: Snippet | readonly Child[] | undefined;
        /** The mark, when `indicator` is not given. */
        children?: Snippet | undefined;
        /** Makes the form carrier required, so an unchecked switch blocks submission. */
        required?: boolean | undefined;
      },
      HTMLButtonElement
    > {}
</script>

<script lang="ts">
  import type { ChangeDetails } from "@bevelo/core";
  // The Svelte adapter for `Switch` on the headless path: the primitive owns
  // the toggle machine; Svelte owns the elements. A labelled switch wraps the
  // control in the label part so the text activates it.
  import { switchPrimitive } from "@bevelo/core";
  import type { PrimitiveSwitchApi } from "@bevelo/core";
  import { usePrimitive, partProps, splitOptions } from "./headless.svelte.js";
  import Describe from "./describe.svelte";
  import HiddenInput from "./hidden-input.svelte";

  let { checked = $bindable(), indicator, children, required = false, ...rest }: SwitchProps = $props();

  const split = $derived(splitOptions(switchPrimitive, rest));
  const _uid = $props.id();
  const handle = usePrimitive(switchPrimitive, () => {
    const report = split.options.onChange;
    return {
      ...split.options,
      checked,
      indicator: indicator !== undefined,
      onChange: (next: boolean, details: ChangeDetails) => {
        report?.(next, details as never);
        if (!details.canceled) checked = next;
      },
    };
  }, _uid);

  /** The primitive's api: `toggle`, `checked`, `setChecked`. */
  export function api(): PrimitiveSwitchApi {
    return handle.api as PrimitiveSwitchApi;
  }

  const carrier = $derived(required ? { required: true } : undefined);
  const root = $derived(handle.part("root"));
  const labelPart = $derived(handle.part("label"));
  const labelText = $derived(handle.part("label-text"));
  const thumb = $derived(handle.part("thumb"));
  const input = $derived(handle.part("input"));
  const state = $derived(handle.state as { labelled?: boolean });
  const mark = $derived(indicator ?? children);
  const label = $derived(split.options.label);
</script>

{#snippet thumbContent()}
  {#if Array.isArray(mark)}{#each mark as child}<Describe node={child} />{/each}{:else if typeof mark === "function"}{@render mark()}{/if}
{/snippet}

{#if root}
  {@const control = root}
  {#if state.labelled === true && labelPart}
    <svelte:element this={labelPart.tag} {...partProps(labelPart, split.attrs)}>{#if labelText}<svelte:element this={labelText.tag} {...partProps(labelText)}>{label}</svelte:element>{/if}<svelte:element this={control.tag} {...partProps(control)}>{#if thumb}<svelte:element this={thumb.tag} {...partProps(thumb)}>{@render thumbContent()}</svelte:element>{/if}<HiddenInput part={input} extra={carrier} /></svelte:element></svelte:element>
  {:else}
    <svelte:element this={control.tag} {...partProps(control, split.attrs)}>{#if thumb}<svelte:element this={thumb.tag} {...partProps(thumb)}>{@render thumbContent()}</svelte:element>{/if}<HiddenInput part={input} extra={carrier} /></svelte:element>
  {/if}
{/if}
